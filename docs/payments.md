# Caution et paiement

Le parcours d'une réservation :

1. **Commande en ligne** ou par l'agence : réservation « en attente », contrat établi.
2. **Caution** : le client la bloque sur sa carte depuis sa réservation, à partir de 5 jours avant le
   départ, ou l'admin autorise la caution sur place. Dans les deux cas, la réservation est confirmée.
3. **Récupération du véhicule** : l'admin encaisse le total (carte, espèces, chèque, virement). La
   facture est émise à ce moment-là.
4. **État des lieux de départ** : refusé tant que la caution n'est pas déposée et le total encaissé.
5. **Retour** : l'admin libère la caution ou en retient une partie.

## Prolongation

- **Le client** la demande depuis sa réservation, avant le retour prévu. Si le véhicule est libre, elle est
  acceptée tout de suite (`RENTAL_POLICY.autoApproveExtensions`) ; sinon l'agence décide. Le client est
  prévenu par e-mail. L'agence peut aussi prolonger directement (téléphone, comptoir, retard).
- Les jours ajoutés sont facturés au tarif et à la remise de la réservation. Toute tranche de 24 h entamée
  sur l'ensemble de la location compte : quelques heures de plus peuvent ne rien coûter.
- La base vérifie que le véhicule est libre sur les jours ajoutés (réservations et rendez-vous).
- **Avant la récupération** du véhicule : le supplément s'ajoute au total encaissé à la récupération.
- **Après la récupération** : le supplément a son propre encaissement et sa propre facture. Le client peut
  le payer en ligne depuis sa réservation (Stripe), ou l'agence l'encaisse sur place. L'état des
  lieux de retour est refusé tant qu'il n'est pas encaissé.
- Le contrat affiche un avenant, et une nouvelle signature est demandée.

## Remise en service

L'état des lieux de retour met le véhicule **hors service**. Il n'est plus proposé aux clients, et ses clés ne
peuvent pas être remises, jusqu'à ce que l'agence le remette en service depuis sa fiche (après nettoyage et
vérifications). Le tableau de bord liste les véhicules à remettre en service. L'agence peut aussi mettre un
véhicule hors service à tout moment (garage, sinistre…).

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
