# Caution et paiement

Le parcours d'une réservation :

1. **Commande en ligne** ou par l'agence : réservation « en attente », contrat établi.
2. **Caution** : le client la bloque sur sa carte depuis sa réservation, à partir de 5 jours avant le
   départ, ou l'admin autorise la caution sur place. Dans les deux cas, la réservation est confirmée.
3. **Récupération du véhicule** : l'admin encaisse le total (carte, espèces, chèque, virement). La
   facture est émise à ce moment-là.
4. **État des lieux de départ** : refusé tant que la caution n'est pas déposée et le total encaissé.
5. **Retour** : l'admin libère la caution ou en retient une partie.

## Pourquoi 5 jours avant le départ

Une empreinte bancaire ne dure qu'environ 7 jours. L'autorisation étendue (jusqu'à 30 jours pour la
location de véhicules) est demandée, mais dépend de la carte et du contrat Stripe (`docs/legal.md` §6).
La page de la réservation affiche la fin réelle de l'empreinte, en rouge si elle tombe avant le retour.

## Mise en route de Stripe

Sans clés, seule la caution sur place est proposée.

1. Dans Stripe, créer un point de terminaison webhook vers `https://<domaine>/api/stripe/webhook`, avec
   les événements `payment_intent.amount_capturable_updated` et `payment_intent.canceled`.
2. Renseigner `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`. Les clés de test commencent par `sk_test_`.
3. En local : `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

## À faire valider

- **Expert-comptable** : une caution retenue n'émet pas de facture aujourd'hui.
- **Juriste** : la mise à jour des CGL (caution, paiement, jeunes conducteurs, signature électronique).
