# OpenRepairPOS — support de deux taxes (TPS + TVQ)

Fork d'OpenRepairPOS v0.5.0 (commit `5845be5`) qui ajoute **deux taxes
configurables** (nom + taux chacune), pensées pour le Québec : **TPS 5 %** et
**TVQ 9,975 %**.

> **État : implémenté et vérifié le 2026-12-07.** Tests automatisés et
> vérification sur serveur local réussis (voir « Vérification » ci-dessous).
> Rien n'est déployé nulle part : c'est une copie locale à pousser sur votre
> propre GitHub pour déployer sur Cloudflare.

## Règle fiscale appliquée

Au Québec, la TPS et la TVQ se calculent **toutes les deux sur le même montant
avant taxes**. La TVQ ne se calcule PAS sur le montant incluant la TPS
(c'était la règle d'avant 2013, abolie le 1er janvier 2013, bulletin du
ministère des Finances 2012-4). Taux combiné : 14,975 %. Chaque taxe est
arrondie au cent (0,005 arrondi au supérieur), séparément.

| Sous-total | TPS (5 %) | TVQ (9,975 %) | Total |
| --- | --- | --- | --- |
| 100,00 $ | 5,00 $ | 9,98 $ | 114,98 $ |
| 79,99 $ | 4,00 $ | 7,98 $ | 91,97 $ |
| 100,00 $ − remise 10 $ (base 90 $) | 4,50 $ | 8,98 $ | 103,48 $ |

Si le deuxième taux est à 0 (ou vide), le comportement est identique à
l'original : une seule taxe. Une ligne non taxable ne produit aucune ligne de
taxe (les montants à 0 $ sont omis du détail).

## Ce qui change (par rapport à l'original)

L'original n'a qu'**un seul taux de taxe** pour toute la boutique (réglage
`tax_rate`, défaut 8,25 %). Ce fork :

- ajoute les réglages `tax1_name` / `tax1_rate` (défaut « TPS » / 5) et
  `tax2_name` / `tax2_rate` (défaut « TVQ » / 9,975) ; `tax_rate` est conservé
  comme repli pour les boutiques existantes (voir migration) ;
- calcule chaque taxe sur la même base taxable (lignes taxables moins remise
  répartie au prorata, comme avant) et arrondit chaque taxe au cent
  séparément avec `money()` ;
- enregistre le détail par taxe sur chaque facture (colonne `taxes`, JSON) :
  la facture affiche une ligne par taxe ; les anciennes factures (sans
  détail) s'affichent avec une seule ligne « Tax » ;
- ventile la taxe collectée par nom dans les rapports (`sales.taxes`) ;
- expose les taxes dans le MCP (`shop_info` → `store.taxes`, et `tax_rate` =
  somme des taux actifs, pour compatibilité).

## Fichiers touchés

| Fichier | Changement |
| --- | --- |
| `src/services.js` | `DEFAULT_SETTINGS` : `tax1_*` / `tax2_*` ; nouveau helper `getTaxes()` ; `calcTotals()` prend la liste des taxes et renvoie `taxes: [{name, rate, amount}]` + `tax` (somme, compatibilité) ; `createInvoice()` enregistre le détail ; `getInvoice()` le relit (repli : une ligne « Tax ») ; `report()` : `sales.tax` (total) + `sales.taxes` (totaux par taxe) ; validation des nouveaux réglages dans `updateSettings()`. |
| `src/db.js` | Nouvelle migration (à la fin de `MIGRATIONS`, anciennes intactes) : `ALTER TABLE invoices ADD COLUMN taxes TEXT NOT NULL DEFAULT '[]'` + copie du `tax_rate` existant vers `tax1_*` (nom « Tax », `tax2_rate` = 0), pour qu'une boutique existante garde exactement son ancienne taxe unique. |
| `src/mcp.js` | `shop_info` expose `taxes: [{name, rate}]` et garde `tax_rate` = somme des taux. |
| `public/app.js` | Réglages → Store : deux champs nom + taux (au lieu de « Sales tax % »). Caisse (POS) : totaux calculés avec les deux taxes, une ligne par taxe. Facture : une ligne par taxe. Rapports : « Tax collected » + détail par taxe. Écran d'installation : « set your taxes ». |
| `test/app.test.js` | Nouveau sous-test « two taxes (TPS + TVQ) » (voir Vérification). |
| `docs/PRODUCT.md` | « sales tax (one shop-wide rate) » → deux taxes configurables ; « Multiple tax rates per sale » retiré de « What we're working on » ; « Last checked » mis à jour. |
| `README-2TAXES.md` | Ce fichier. |

## Comment régler les deux taxes

Réglages → Store : **Tax 1** (nom + taux) et **Tax 2** (nom + taux).
Défauts du fork : Tax 1 = TPS 5 %, Tax 2 = TVQ 9,975 %.
Mettre le taux de la Tax 2 à 0 pour revenir à une seule taxe.
Les factures déjà émises gardent le détail enregistré au moment de leur
création ; changer les taux n'affecte que les nouvelles factures.

## Déployer sur Cloudflare depuis votre GitHub

1. Créez un dépôt GitHub (privé ou public) et poussez-y ce code.
2. Sur la page du dépôt, cliquez **Deploy to Cloudflare** (ou utilisez le
   bouton sur openrepairpos.com en pointant vers votre dépôt).
3. Connectez-vous à Cloudflare (compte gratuit) et à GitHub, puis **Deploy**.
4. Ouvrez l'adresse fournie (ex. `openrepairpos.<nom>.workers.dev`) et créez
   le compte propriétaire immédiatement (cochez « Add sample data » pour
   essayer avec des fausses données).
5. Réglages → Store : vérifiez que Tax 1 = TPS 5 % et Tax 2 = TVQ 9,975 %,
   devise CAD, fuseau `America/Toronto`.
6. Sécurité : avant d'ouvrir l'adresse, ajoutez une variable `SETUP_CODE`
   dans Cloudflare (Workers → openrepairpos → Settings → Variables) pour
   que personne d'autre ne devienne administrateur.

Mises à jour : un déploiement Cloudflare est une copie dans votre GitHub ;
il ne se met pas à jour tout seul quand le projet d'origine publie une
nouvelle version. Les modifications de ce fork (deux taxes) devront être
fusionnées à la main lors des mises à jour.

## Reçu thermique 80 mm (ajouté le 2026-12-08)

La facture s'imprime aussi en format reçu 80 mm, pour une imprimante
thermique branchée au PC : bouton **« Print 80mm receipt »** sur la page
de la facture. Même contenu que la facture A4/lettre (en-tête boutique,
lignes, TPS et TVQ séparées, total, payé, solde, paiements, conditions),
mais en lignes empilées, sans tableau large — comme un vrai reçu de
caisse. Le reçu reprend le mécanisme d'impression existant (étiquette
62 mm) : `#print-area.receipt80 { width: 80mm; }`. Dans la boîte de
dialogue d'impression du navigateur, choisir le papier 80 mm (rouleau)
et des marges minimales.

Fichiers : `public/app.js` (`receipt80()`, bouton sur la page facture),
`public/app.css` (règles `.receipt80` et `@media print`),
`test/app.test.js` (test « 80mm thermal receipt… » : il exécute le
constructeur du reçu avec des données de facture et vérifie TPS 5,00 $,
TVQ 9,98 $, total 114,98 $ pour 100 $, et l'absence de tableau large).

Vérification : `npm test` **15/15** (14/14 avant + le nouveau test du
reçu). Rendu vérifié avec une facture 79,99 $ → TPS 4,00 $ + TVQ 7,98 $
= 91,97 $. Rien déployé, rien poussé sur GitHub.

## Vérification (faite le 2026-12-07)

- [x] `npm test` : **14/14 passent**, sur Node.js et contre `wrangler dev`
      (runtime Cloudflare), y compris le nouveau sous-test « two taxes
      (TPS + TVQ) » : 100 $ → 114,98 $, 79,99 $ → 91,97 $, remise
      100 $ − 10 $ → 103,48 $, ligne non taxable → 0 $, repli une seule
      taxe (`tax2_rate` = 0 → 100 $ → 105,00 $).
- [x] Serveur local avec données de démo (CAD, `America/Toronto`,
      TPS 5 % / TVQ 9,975 %) : facture 100,00 $ → TPS 5,00 $, TVQ 9,98 $,
      total 114,98 $ (deux lignes visibles et relues depuis la facture
      enregistrée) ; facture 79,99 $ → TPS 4,00 $, TVQ 7,98 $, total
      91,97 $.
- [x] Rapport : taxe collectée ventilée par taxe (TPS 14,95 $,
      TVQ 29,84 $ sur la période de test, données de démo incluses) et la
      somme des ventilations égale le total de taxe (44,79 $).
- [x] MCP : `shop_info` renvoie
      `taxes: [{TPS, 5}, {TVQ, 9.975}]` et `tax_rate: 14.975`.
- [x] Migration (rétrocompatibilité) : une base de l'original v0.5.0 avec
      un `tax_rate` de 8,25 % explicitement enregistré, ouverte par ce fork,
      devient Tax 1 = « Tax » 8,25 %, Tax 2 = 0 — une facture de 100 $
      donne toujours taxe 8,25 $, total 108,25 $.
- [x] Serveurs de test arrêtés après vérification. Rien déployé, rien
      poussé sur GitHub.

Une décision de détail : les taxes à montant 0 $ sont omises du détail
d'une facture (une facture entièrement non taxable n'affiche aucune ligne
de taxe). Ce point a fait échouer une première version du test, corrigée
en conséquence (le détail ne liste que les taxes réellement facturées).
