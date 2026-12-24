# Caution et paiement

Le parcours d'une réservation :

1. **Commande en ligne** ou par l'agence : réservation **confirmée** d'office, caution au comptoir (D32),
   contrat établi. Une réservation sans compte attend son lien (« en attente ») puis devient confirmée.
2. **Caution** : prise au comptoir à la remise des clés. Le dépôt en ligne (Stripe) reste dans le code, inactif.
3. **Récupération du véhicule** : l'admin encaisse le total (carte, espèces, chèque, virement). La
   facture est émise à ce moment-là.
4. **État des lieux de départ** : refusé tant que le total n'est pas encaissé (et le permis vérifié). La caution
   au comptoir (`ON_SITE`, D32) est tenue pour acquise : l'application n'enregistre pas sa remise, c'est à
   l'agence de la prendre avant de donner les clés. Seule une caution en ligne pas encore bloquée arrêterait
   l'état des lieux (`depositMissing`), et ce parcours est inactif.
5. **Retour** : l'admin libère la caution ou en retient une partie.

## Non-présentation

Une réservation confirmée n'expire jamais seule (D32). Si le client ne vient pas, l'agence l'annule à la main avec
le motif « Client absent au départ » ; le départ en retard reste dans « À traiter en priorité » en attendant.
Les frais de non-présentation (article 11 des CGL) sont réclamés par l'agence, hors de l'application. Aucun
e-mail d'annulation n'est envoyé : l'agence prévient le client elle-même.

Seules les anciennes réservations « en attente » (avant D32) et les réservations sans compte non confirmées
s'annulent encore seules (`expireStaleBookings`).

Le traitement se fait à chaque recherche, réservation, planning ou tableau de bord, et par la tâche planifiée
`/api/cron/bookings` (`docs/deploy-ovh.md` §7), pour prévenir le client même si personne n'ouvre le site.

## Rappels de caution

La tâche planifiée `/api/cron/bookings` écrit au client avant son départ (`sendDepositReminders`,
`src/server/deposits.ts`) :

- **Sans paiement en ligne** (aujourd'hui) : un e-mail la veille du départ, à chaque réservation confirmée pas
  encore partie. Caution au comptoir, montant, permis original et carte bancaire au nom du conducteur.
- **Avec Stripe** : un premier e-mail à l'ouverture du dépôt en ligne (5 jours avant), un dernier la veille.

`Booking.depositReminders` compte les rappels envoyés : jamais deux fois le même.

## Annulation demandée par le client

Jusqu'à 24 h avant le départ (article 11 des CGL), le client demande l'annulation depuis sa réservation ; la page
affiche les frais de 30 %. Faite dans ce délai, l'annulation est de droit : l'agence l'enregistre (pas de refus
possible) et gère frais et remboursement de son côté. Après ce délai,
la page lui dit d'appeler l'agence. Règles : `RENTAL_POLICY` et `src/lib/cancellation-request.ts`.

## Prolongation

> Une prolongation facturée à part et jamais payée se retire depuis la fiche réservation (« Retirer la prolongation »,
> D67) : la fin et le total reviennent à leur valeur d'avant. Payée après l'annulation de la réservation, elle est
> remboursée en ligne et refusée au comptoir.

- **Le client** la demande depuis sa réservation, avant le retour prévu. Si le véhicule est libre, elle est
  acceptée tout de suite (`RENTAL_POLICY.autoApproveExtensions`), tant que la location entière reste dans la
  durée maximale en ligne (`maxOnlineRentalDays`) et l'horizon ; sinon l'agence décide. Le client est
  prévenu par e-mail. L'agence peut aussi prolonger directement (téléphone, comptoir, retard).
- Les jours ajoutés sont facturés au tarif et à la remise de la réservation, même au-delà de la durée maximale de
  cette remise (décision du porteur, D67). Toute tranche de 24 h entamée
  sur l'ensemble de la location compte : quelques heures de plus peuvent ne rien coûter.
- La base vérifie que le véhicule est libre sur les jours ajoutés (réservations et rendez-vous).
- **Avant la récupération** du véhicule : le supplément s'ajoute au total encaissé à la récupération.
- **Après la récupération** : le supplément a son propre encaissement et sa propre facture. Le client peut
  le payer en ligne depuis sa réservation (Stripe), ou l'agence l'encaisse sur place. L'état des
  lieux de retour est refusé tant qu'il n'est pas encaissé.
- Le contrat affiche un avenant, et une nouvelle signature est demandée.
- Une prolongation demandée par le client d'une **voiture de courtoisie SAV** (payée par le partenaire) est
  refusée : seule l'agence la prolonge. L'agence peut aussi régulariser un retour en retard avec une nouvelle
  fin déjà passée.

## Changement de prix après paiement

Nouvelle date de retour (D50), retour anticipé ou facture corrigée : l'ancienne facture est annulée par un avoir
et une nouvelle est émise (`reissueInvoice`). Elle n'est dite « payée » que si les paiements enregistrés couvrent
son total ; sinon elle indique un reste à régler. La fiche de la réservation affiche alors le solde et le bouton
**« Encaisser le solde »** (ou **« Rembourser »** si le client a trop payé) : le montant est lu en base
(`settleBalance`), un remboursement est enregistré comme un paiement négatif. Une fois le solde encaissé, la
facture est réémise, payée. Les prolongations facturées à part ne sont jamais refacturées par une correction.

Frais de retour (D59, retard et carburant) : même chemin. L'agence les facture sur la réservation rendue (bloc
« Frais de retour », proposition du barème de `/admin/return-fees`) ; la facture est corrigée avec une ligne par
frais, puis le solde s'encaisse comme ci-dessus. Un frais retiré après paiement donne un remboursement.

## Remise en service

Après l'état des lieux de retour, le véhicule redevient **disponible** (D53), sauf si l'agence choisit un autre
état sur ce même état des lieux (En attente, Garage, CT, Indisponible, HS). Il reste alors hors location jusqu'à
ce que l'agence change son état depuis sa fiche. L'agence peut aussi choisir à tout moment un état qui le retire
de la location (D49).

## Véhicule pas encore revenu

Une voiture dont la location a commencé sans état des lieux de retour n'est plus proposée, même après la
date de retour prévue : elle est peut-être en retard. Il en va de même pour une voiture avec un dégât
« majeur » non réparé. Elle redevient disponible avec l'état des lieux de retour, ou la réparation.

## Pourquoi 5 jours avant le départ

Une empreinte bancaire ne dure qu'environ 7 jours. L'autorisation étendue (jusqu'à 30 jours pour la
location de véhicules) est demandée, mais dépend de la carte et du contrat Stripe (`docs/legal.md` §6).
La page de la réservation affiche la fin réelle de l'empreinte, en rouge si elle tombe avant le retour.

## Mise en route de Stripe

Sans clés, seule la caution sur place est proposée.

1. Dans Stripe, créer un point de terminaison webhook vers `https://<domaine>/api/stripe/webhook`, avec
   les événements `payment_intent.amount_capturable_updated`, `payment_intent.canceled` et
   `payment_intent.succeeded` (supplément de prolongation payé en ligne).
2. Renseigner `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`. Les clés de test commencent par `sk_test_`.
3. En local : `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

## À faire valider

- **Expert-comptable** : une caution retenue n'émet pas de facture aujourd'hui.
- **Juriste** : la mise à jour des CGL (caution, paiement, jeunes conducteurs, signature électronique).
