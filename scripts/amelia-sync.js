// Amelia → OpenRepairPOS sync bridge (CellTop).
//
// Reads new Amelia booking notification emails from Gmail (the same query
// the `celltop-booking-watch` cron uses) and creates the matching
// appointments in the POS via POST /api/appointments.
//
// What Amelia actually puts in those emails (verified 2026-12-08 against
// real notifications):
//   * Each booking produces TWO emails sharing one Gmail thread_id:
//       - admin mail, to celltopmtl@gmail.com: "Hi Tech1 1, You have one
//         confirmed <Service> appointment at <address> on <date FR> at
//         <time>."  -> service + date/time, but NO customer name.
//       - customer mail, to the customer (BCC celltopmtl@gmail.com):
//         "Dear <Name>, You have successfully scheduled <Service>
//         appointment with Tech1 1 ... on <date FR> <time>."
//         -> customer name + customer email, same service/date/time.
//   * Subject: "<Service> Appointment Approved" (also Pending / Canceled).
//   * NOT in either email: customer phone number, appointment duration,
//     Amelia booking id. So phone is sent empty and duration defaults to
//     30 minutes (the POS default); the customer email goes in notes.
//
// Dedup: one booking = one Gmail thread_id. Synced thread ids (with the
// POS appointment id) are kept in a state file OUTSIDE this repo
// (default ~/workspace/celltop/amelia-sync-state.json) because it holds
// customer names. Never commit that file.
//
// Usage:
//   node scripts/amelia-sync.js            # dry-run (default): shows what
//                                          # would be created, sends nothing,
//                                          # writes no state.
//   node scripts/amelia-sync.js --live     # really creates the appointments.
//                                          # Needs POS_API_KEY in the env.
//   node scripts/amelia-sync.js --live --state /path/to/state.json
//
// Env: POS_API_URL (default https://celltop-pos.celltopmtl.workers.dev),
//      POS_API_KEY (required for --live only, never logged),
//      AMELIA_SYNC_STATE (default state path), GMAIL_CLI, AMELIA_SYNC_MINUTES.
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_POS_URL = 'https://celltop-pos.celltopmtl.workers.dev';
const DEFAULT_STATE = path.join(os.homedir(), 'workspace', 'celltop', 'amelia-sync-state.json');
const DEFAULT_GMAIL_CLI = '/opt/hatch/bin/hatch_gws_cli';
// Same query as the celltop-booking-watch cron.
const GMAIL_QUERY = 'from:celltopmtl@12292874.brevosend.com subject:Appointment newer_than:1d';
const ADMIN_EMAIL = 'celltopmtl@gmail.com';
const MAX_SEEN_IDS = 200;

// French month names as Amelia/Brevo writes them ("décembre 8, 2026").
// Accent-less spellings accepted too, in case a template changes.
const FRENCH_MONTHS = {
  janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6,
  juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11,
  'décembre': 12, decembre: 12,
};

function stripMarkup(text) {
  return String(text || '')
    .replace(/\*\*/g, '') // bold markers
    .replace(/\s+/g, ' ') // newlines / double spaces inside the sentences
    .trim();
}

// "décembre 8, 2026" + "2:00 pm" -> "2026-12-08T14:00" (local time).
// Returns null when the date cannot be parsed.
function parseFrenchDateTime(dateStr, timeStr) {
  const d = String(dateStr || '').trim().toLowerCase();
  const m = d.match(/^([a-zàâäéèêëîïôöùûüç]+)\s+(\d{1,2}),\s+(\d{4})$/);
  if (!m) return null;
  const month = FRENCH_MONTHS[m[1]];
  if (!month) return null;
  const t = String(timeStr || '').trim().toLowerCase().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/);
  if (!t) return null;
  let hour = Number(t[1]);
  const minute = t[2];
  if (t[3] === 'pm' && hour !== 12) hour += 12;
  if (t[3] === 'am' && hour === 12) hour = 0;
  if (hour < 0 || hour > 23) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${m[3]}-${pad(month)}-${pad(Number(m[2]))}T${pad(hour)}:${minute}`;
}

// Subject: "<Service> Appointment Approved|Pending|Canceled|Cancelled".
function parseSubject(subject) {
  const m = String(subject || '').trim().match(/^(.+?)\s+Appointment\s+(Approved|Pending|Canceled|Cancelled)$/i);
  if (!m) return null;
  return { service: m[1].trim(), status: m[2].toLowerCase() };
}

// Parse one Gmail message (+read JSON shape). Returns a partial booking or
// null (with a reason) when the message is not a usable Amelia notification.
function parseAmeliaMessage(msg) {
  const subject = parseSubject(msg.subject);
  if (!subject) return { ok: false, reason: `sujet non-Amelia : ${String(msg.subject || '').slice(0, 80)}` };
  const body = stripMarkup(msg.body_text || '');
  if (!body) return { ok: false, reason: 'corps vide' };

  const to = (msg.to || []).map((r) => (r.email || '').toLowerCase());
  const isAdminMail = to.includes(ADMIN_EMAIL);

  // Admin mail: "...confirmed <Service> appointment at <address> on
  // <date> at <time>."  Customer mail: "...on <date> <time>."
  let when = body.match(/on\s+([a-zàâäéèêëîïôöùûüç]+\s+\d{1,2},\s+\d{4})\s+at\s+(\d{1,2}:\d{2}\s*[ap]m)/i)
    || body.match(/on\s+([a-zàâäéèêëîïôöùûüç]+\s+\d{1,2},\s+\d{4})\s+(\d{1,2}:\d{2}\s*[ap]m)/i);
  if (!when) return { ok: false, reason: 'date/heure introuvable dans le corps' };
  const starts_at = parseFrenchDateTime(when[1], when[2]);
  if (!starts_at) return { ok: false, reason: `date illisible : ${when[1]} ${when[2]}` };

  // Customer name only exists in the customer mail ("Dear <Name>,").
  let name = null;
  let customerEmail = null;
  if (!isAdminMail) {
    // No ^ anchor: the body starts with a Brevo tracking-pixel image.
    const dear = body.match(/Dear\s+(.+?),\s+You have successfully scheduled/i);
    if (dear) name = dear[1].trim();
    customerEmail = (msg.to || [])[0] ? (msg.to[0].email || null) : null;
  }
  return {
    ok: true,
    gmail_id: msg.id,
    thread_id: msg.thread_id || msg.id,
    service: subject.service,
    status: subject.status,
    starts_at,
    name,
    customer_email: customerEmail,
    is_admin_mail: isAdminMail,
  };
}

// Merge the (usually two) messages of one Gmail thread into one booking.
// The customer mail supplies the name/email; the admin mail is the fallback
// for service/date when the customer mail is missing.
function mergeThread(messages) {
  const parsed = messages.map(parseAmeliaMessage).filter((p) => p.ok);
  if (!parsed.length) return { ok: false, reason: 'aucun message exploitable dans le fil' };
  const first = parsed[0];
  const customer = parsed.find((p) => !p.is_admin_mail);
  const src = customer || first;
  if (first.status !== 'approved') {
    return { ok: false, skip: true, reason: `statut « ${first.status} » — seuls les « Approved » sont synchronisés` };
  }
  return {
    ok: true,
    thread_id: first.thread_id,
    gmail_ids: parsed.map((p) => p.gmail_id),
    service: src.service,
    status: first.status,
    starts_at: src.starts_at,
    name: src.name || null,
    customer_email: src.customer_email || null,
  };
}

// POS payload for POST /api/appointments. Phone and duration are not in the
// Amelia emails: phone stays empty, duration defaults to 30 min.
function buildPosPayload(booking, minutes = 30) {
  const name = booking.name || 'Client Amelia';
  const notes = [
    `Réservation Amelia — fil Gmail ${booking.thread_id}.`,
    booking.customer_email ? `Courriel client : ${booking.customer_email}.` : null,
    booking.name ? null : 'Nom du client absent du courriel Amelia (seul le courriel admin reçu).',
    'Téléphone non fourni par Amelia — à compléter à l’arrivée du client.',
  ].filter(Boolean).join(' ');
  return {
    name,
    phone: '',
    starts_at: booking.starts_at,
    minutes,
    title: booking.service,
    notes,
    source: 'amelia',
  };
}

function loadState(statePath) {
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    return { seen_ids: Array.isArray(raw.seen_ids) ? raw.seen_ids : [], synced: raw.synced || {} };
  } catch {
    return { seen_ids: [], synced: {} };
  }
}

function saveState(statePath, state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  state.seen_ids = state.seen_ids.slice(-MAX_SEEN_IDS);
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
}

function runGmailCli(cli, args) {
  const out = execFileSync(cli, args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  // No messages in the window -> the CLI prints nothing at all.
  if (!out || !out.trim()) return {};
  return JSON.parse(out);
}

function listRecentMessages(cli) {
  const res = runGmailCli(cli, ['gmail', '+triage', '--query', GMAIL_QUERY, '--max', '20', '--format', 'json']);
  return res.messages || [];
}

function readMessages(cli, ids) {
  if (!ids.length) return [];
  const args = ['gmail', '+read', '--format', 'json'];
  for (const id of ids) args.push('--id', id);
  const res = runGmailCli(cli, args);
  if (Array.isArray(res.messages)) return res.messages;
  if (res.id) return [res]; // single-message read returns a bare object
  return [];
}

const DEFAULT_POS_HELPER = path.join(os.homedir(), 'workspace', 'custom-connectors', 'custom.celltop-pos', 'bin', 'celltop-pos.py');
async function createAppointment(posUrl, apiKey, payload) {
  // Preferred path: the vault-backed connector helper, so no raw API
  // key ever sits in an environment variable.
  const helper = process.env.POS_HELPER || (fs.existsSync(DEFAULT_POS_HELPER) ? DEFAULT_POS_HELPER : '');
  if (helper && !apiKey) {
    const out = execFileSync('python3', [helper, 'POST', '/api/appointments', '--data', JSON.stringify(payload)], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    return JSON.parse(out);
  }
  const res = await fetch(`${posUrl.replace(/\/$/, '')}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* keep raw text */ }
  if (!res.ok) {
    const detail = (body && (body.error || body.message)) || text.slice(0, 200);
    throw new Error(`POS ${res.status} : ${detail}`);
  }
  return body || {};
}

function resolvePath(p) {
  if (!p) return p;
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

async function main(argv = process.argv.slice(2)) {
  const live = argv.includes('--live');
  const dryRun = !live;
  const stateFlag = argv.includes('--state') ? argv[argv.indexOf('--state') + 1] || null : null;
  const posUrl = process.env.POS_API_URL || DEFAULT_POS_URL;
  const apiKey = process.env.POS_API_KEY || '';
  const minutes = Number(process.env.AMELIA_SYNC_MINUTES || 30) || 30;
  const cli = process.env.GMAIL_CLI || DEFAULT_GMAIL_CLI;
  const statePath = resolvePath(stateFlag || process.env.AMELIA_SYNC_STATE || DEFAULT_STATE);

  if (live && !apiKey && !fs.existsSync(process.env.POS_HELPER || DEFAULT_POS_HELPER)) {
    console.error('ERREUR : --live exige le helper connecteur POS ou POS_API_KEY.');
    return 1;
  }

  const log = (line) => console.log(line);
  log(`Amelia → POS — mode ${dryRun ? 'DRY-RUN (rien ne sera envoyé, état non modifié)' : 'LIVE'} — POS : ${posUrl}`);
  if (live) log('Clé API : fournie (non affichée).');

  let state;
  try {
    state = loadState(statePath);
  } catch (e) {
    console.error(`ERREUR : état illisible (${statePath}) : ${e.message}`);
    return 1;
  }
  const seen = new Set(state.seen_ids);

  let listed;
  try {
    listed = listRecentMessages(cli);
  } catch (e) {
    console.error(`ERREUR : lecture Gmail impossible (${cli}) : ${e.message}`);
    return 1;
  }
  const freshIds = listed.map((m) => m.id).filter((id) => id && !seen.has(id));
  log(`${listed.length} courriel(s) Amelia récent(s), ${freshIds.length} nouveau(x).`);
  if (!freshIds.length) return 0;

  let messages;
  try {
    messages = readMessages(cli, freshIds);
  } catch (e) {
    console.error(`ERREUR : lecture des courriels impossible : ${e.message}`);
    return 1;
  }

  // Group by Gmail thread: one booking = one thread (admin mail + customer mail).
  const threads = new Map();
  for (const m of messages) {
    const key = m.thread_id || m.id;
    if (!threads.has(key)) threads.set(key, []);
    threads.get(key).push(m);
  }

  let created = 0;
  let skipped = 0;
  let failed = 0;
  const newSeen = [];

  for (const [threadId, msgs] of threads) {
    for (const m of msgs) newSeen.push(m.id);
    if (state.synced[threadId]) {
      const s = state.synced[threadId];
      log(`[ignoré] ${s.starts_at} ${s.service} — ${s.name} (déjà synchronisé, rdv POS #${s.pos_id})`);
      skipped++;
      continue;
    }
    const booking = mergeThread(msgs);
    if (!booking.ok) {
      log(`[ignoré] fil ${threadId} : ${booking.reason}`);
      skipped++;
      continue;
    }
    const payload = buildPosPayload(booking, minutes);
    const who = `${booking.name || 'Client Amelia'}${booking.customer_email ? ` <${booking.customer_email}>` : ''}`;
    if (dryRun) {
      log(`[dry-run] CRÉERAIT : ${payload.starts_at} (${payload.minutes} min) — ${payload.title} — ${who}`);
      continue;
    }
    try {
      const createdAppt = await createAppointment(posUrl, apiKey, payload);
      state.synced[threadId] = {
        name: payload.name,
        service: payload.title,
        starts_at: payload.starts_at,
        customer_email: booking.customer_email,
        gmail_ids: booking.gmail_ids,
        pos_id: createdAppt.id ?? null,
        synced_at: new Date().toISOString(),
      };
      log(`[créé] ${payload.starts_at} — ${payload.title} — ${who} → rdv POS #${createdAppt.id ?? '?'}`);
      created++;
    } catch (e) {
      console.error(`[ERREUR] ${payload.starts_at} — ${payload.title} — ${who} : ${e.message} (sera retenté au prochain passage)`);
      failed++;
    }
  }

  if (!dryRun) {
    state.seen_ids = [...state.seen_ids, ...newSeen].slice(-MAX_SEEN_IDS);
    try {
      saveState(statePath, state);
    } catch (e) {
      console.error(`ERREUR : impossible d’écrire l’état (${statePath}) : ${e.message}`);
      return 1;
    }
    log(`État sauvegardé : ${statePath} (${Object.keys(state.synced).length} réservation(s) synchronisée(s) au total).`);
  } else {
    log('Dry-run : état non modifié (relancez en --live pour synchroniser).');
  }
  log(`Résumé : ${created} créé(s), ${skipped} ignoré(s), ${failed} en échec.`);
  return failed ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(`ERREUR fatale : ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseAmeliaMessage, mergeThread, parseFrenchDateTime, parseSubject, buildPosPayload, GMAIL_QUERY };
