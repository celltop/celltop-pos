// Tests for scripts/amelia-sync.js (Amelia -> OpenRepairPOS bridge).
//
// Fixtures mirror the REAL Amelia/Brevo email format (verified 2026-12-08)
// but use fictitious names and addresses — no real customer data here.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseAmeliaMessage, mergeThread, parseFrenchDateTime, parseSubject, buildPosPayload,
} = require('../scripts/amelia-sync');

const ADDRESS = '1134-A Avenue du Mont-Royal E, Montréal, QC H2J 1X8';

// Admin mail of a booking: service + date/time, no customer name.
function adminMail({ id, thread, service, date, time }) {
  return {
    id,
    thread_id: thread,
    subject: `${service} Appointment Approved`,
    to: [{ email: 'celltopmtl@gmail.com' }],
    body_text: `![](https://example.invalid/tr/op/xxx) Hi **Tech1 1**,\n\nYou have one confirmed\n **${service}** appointment at **${ADDRESS}** on\n **${date}** at **${time}**. The appointment\n is added to your schedule.\n\nThank you,\n**CELLTOP**`,
  };
}

// Customer mail of the same booking: name + email, same service/date/time.
function customerMail({ id, thread, service, name, email, date, time }) {
  return {
    id,
    thread_id: thread,
    subject: `${service} Appointment Approved`,
    to: [{ email }],
    bcc: [{ email: 'celltopmtl@gmail.com' }],
    body_text: `![](https://example.invalid/tr/op/yyy) Dear **${name}**,\n\nYou have successfully scheduled\n **${service}** appointment with **Tech1 1**. We are\n waiting you at **${ADDRESS} **on **${date} ${time}**.\n\nThank you for choosing our company,\n**CELLTOP**`,
  };
}

const PAIR = {
  service: 'Screen Repair PREMIUM iPhone 13 Pro Max',
  date: 'décembre 8, 2026',
  time: '2:00 pm',
  name: 'Jean Exemple',
  email: 'jean.exemple@example.com',
};

test('parses an admin + customer pair into one booking', () => {
  const merged = mergeThread([
    adminMail({ id: 'msg-admin-1', thread: 'thread-1', ...PAIR }),
    customerMail({ id: 'msg-cust-1', thread: 'thread-1', ...PAIR }),
  ]);
  assert.equal(merged.ok, true);
  assert.equal(merged.thread_id, 'thread-1');
  assert.equal(merged.service, 'Screen Repair PREMIUM iPhone 13 Pro Max');
  assert.equal(merged.status, 'approved');
  assert.equal(merged.starts_at, '2026-12-08T14:00');
  assert.equal(merged.name, 'Jean Exemple');
  assert.equal(merged.customer_email, 'jean.exemple@example.com');
  assert.deepEqual(merged.gmail_ids, ['msg-admin-1', 'msg-cust-1']);
});

test('admin mail alone still parses (name missing, as in real life)', () => {
  const parsed = parseAmeliaMessage(adminMail({ id: 'msg-admin-2', thread: 'thread-2', ...PAIR }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.name, null);
  assert.equal(parsed.starts_at, '2026-12-08T14:00');
  assert.equal(parsed.is_admin_mail, true);

  const merged = mergeThread([adminMail({ id: 'msg-admin-2', thread: 'thread-2', ...PAIR })]);
  assert.equal(merged.ok, true);
  assert.equal(merged.name, null);
  // Payload falls back to a placeholder name, never an empty one.
  const payload = buildPosPayload(merged);
  assert.equal(payload.name, 'Client Amelia');
  assert.match(payload.notes, /Nom du client absent/);
});

test('French months and 12-hour clock', () => {
  assert.equal(parseFrenchDateTime('septembre 29, 2026', '10:30 am'), '2026-09-29T10:30');
  assert.equal(parseFrenchDateTime('novembre 28, 2026', '3:00 pm'), '2026-11-28T15:00');
  assert.equal(parseFrenchDateTime('novembre 16, 2026', '12:30 pm'), '2026-11-16T12:30');
  assert.equal(parseFrenchDateTime('novembre 11, 2026', '11:30 am'), '2026-11-11T11:30');
  assert.equal(parseFrenchDateTime('janvier 5, 2027', '12:30 am'), '2027-01-05T00:30');
  assert.equal(parseFrenchDateTime('février 2, 2027', '9:05 am'), '2027-02-02T09:05');
  assert.equal(parseFrenchDateTime('not a date', '2:00 pm'), null);
  assert.equal(parseFrenchDateTime('décembre 8, 2026', '25:00 pm'), null);
});

test('lowercase customer names are kept as written', () => {
  const merged = mergeThread([
    customerMail({ id: 'm1', thread: 't3', service: 'Screen Repair PREMIUM XR', name: 'alex martin', email: 'alex.martin@example.com', date: 'décembre 6, 2026', time: '2:00 pm' }),
  ]);
  assert.equal(merged.ok, true);
  assert.equal(merged.name, 'alex martin');
  assert.equal(merged.starts_at, '2026-12-06T14:00');
});

test('subject parsing: service and status', () => {
  assert.deepEqual(parseSubject('Battery Replacement 13 Appointment Approved'), { service: 'Battery Replacement 13', status: 'approved' });
  assert.deepEqual(parseSubject('Screen Repair Econo Pixel 7 Pro Appointment Pending'), { service: 'Screen Repair Econo Pixel 7 Pro', status: 'pending' });
  assert.deepEqual(parseSubject('Screen Repair Econo Pixel 7 Pro Appointment Canceled'), { service: 'Screen Repair Econo Pixel 7 Pro', status: 'canceled' });
  assert.equal(parseSubject('Votre facture est prête'), null);
  assert.equal(parseSubject(''), null);
});

test('non-approved bookings are skipped, not synced', () => {
  const pending = adminMail({ id: 'm2', thread: 't4', service: 'Screen Repair Econo Pixel 7 Pro', date: 'décembre 9, 2026', time: '11:00 am' });
  pending.subject = 'Screen Repair Econo Pixel 7 Pro Appointment Pending';
  const merged = mergeThread([pending]);
  assert.equal(merged.ok, false);
  assert.equal(merged.skip, true);
  assert.match(merged.reason, /pending/);
});

test('POS payload shape matches POST /api/appointments', () => {
  const merged = mergeThread([
    adminMail({ id: 'msg-admin-1', thread: 'thread-1', ...PAIR }),
    customerMail({ id: 'msg-cust-1', thread: 'thread-1', ...PAIR }),
  ]);
  const payload = buildPosPayload(merged);
  assert.deepEqual(payload, {
    name: 'Jean Exemple',
    phone: '', // Amelia emails never include the phone number
    starts_at: '2026-12-08T14:00',
    minutes: 30, // duration is not in the emails either (POS default)
    title: 'Screen Repair PREMIUM iPhone 13 Pro Max',
    notes: 'Réservation Amelia — fil Gmail thread-1. Courriel client : jean.exemple@example.com. Téléphone non fourni par Amelia — à compléter à l’arrivée du client.',
    source: 'amelia',
  });
  assert.equal(buildPosPayload(merged, 45).minutes, 45);
});

test('unparsable messages fail cleanly instead of crashing', () => {
  assert.equal(parseAmeliaMessage({ id: 'x', subject: 'Screen Repair XR Appointment Approved', to: [], body_text: 'hello' }).ok, false);
  assert.equal(parseAmeliaMessage({ id: 'x', subject: 'Re: hello', to: [], body_text: 'hello' }).ok, false);
  assert.equal(mergeThread([]).ok, false);
});

test('both mails of a pair share one dedup key (the thread id)', () => {
  const a = parseAmeliaMessage(adminMail({ id: 'msg-admin-1', thread: 'thread-1', ...PAIR }));
  const c = parseAmeliaMessage(customerMail({ id: 'msg-cust-1', thread: 'thread-1', ...PAIR }));
  assert.equal(a.thread_id, c.thread_id);
  assert.equal(a.starts_at, c.starts_at);
  assert.equal(a.service, c.service);
});
