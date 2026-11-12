# Journal des décisions

Chaque décision technique notable : ce qui a été choisi, les alternatives écartées et pourquoi.
On ajoute une ligne, on ne réécrit pas une décision passée : si elle change, une nouvelle entrée
la remplace et le dit. Les décisions qui reviennent au porteur du projet sont en fin de document.

Statuts : **Pris** (appliqué dans le code), **À valider** (appliqué, à confirmer par le porteur),
**En attente** (rien n'est fait tant que le porteur n'a pas tranché).

## Mise en ligne (12 novembre 2026)

### D1. Hébergement : un VPS OVHcloud avec Docker compose — Pris

- **Choix** : un seul VPS en France qui fait tourner le site, PostgreSQL et Caddy
  (`docker-compose.prod.yml`, guide `docs/deploy-ovh.md`).
- **Écartés** :
  - _Hébergement web mutualisé OVHcloud_ : pas de Docker, Node limité, pas de PostgreSQL 18.
  - _OVHcloud Managed Kubernetes / Public Cloud_ : trop lourd pour une agence et un site.
  - _Google Cloud Run_ (envisagé au départ) : le porteur a choisi OVHcloud ; le code reste
    portable (même image, configuration par variables d'environnement).
- **Pourquoi** : coût bas et prévisible, données en France (RGPD), une seule machine à
  comprendre. Limite acceptée : pas de redondance ; une panne du VPS coupe le site le temps de
  le relancer ou de restaurer (§D5).

### D2. HTTPS et proxy : Caddy — Pris

- **Choix** : Caddy devant l'app (`deploy/Caddyfile`), certificats Let's Encrypt automatiques,
  `www` redirigé vers `locali.re`, pas de mise en tampon des réponses (streaming Next).
- **Écartés** : _nginx + certbot_ (deux outils à configurer et à renouveler), _Traefik_
  (configuration par étiquettes Docker, plus difficile à relire).
- **Pourquoi** : trois lignes de configuration, renouvellement sans intervention. La doc Next
  (`self-hosting.md`) demande un proxy devant le serveur et l'absence de tampon : c'est fait.

### D3. Adresse IP des visiteurs derrière le proxy — Pris

- **Choix** : aucun réglage dans Better Auth. Seul Caddy est exposé ; il remplace
  `X-Forwarded-For` par l'IP réelle du visiteur, ce que lisent la limite de tentatives de
  connexion et la signature du contrat.
- **Écarté** : déclarer des proxys de confiance dans Better Auth (`trustedProxies`) : inutile
  avec un seul proxy qui écrase l'en-tête.
- **Condition** : ne jamais publier le port 3000 de l'app ; sinon un visiteur pourrait
  choisir son IP et contourner la limite de tentatives.

### D4. Base de données : PostgreSQL dans Docker sur le VPS — Pris

- **Choix** : conteneur `postgres:18-alpine`, volume `db-data`, sans port exposé.
- **Écarté** : _base managée OVHcloud_ (sauvegardes et mises à jour gérées, mais coût plusieurs
  fois supérieur au VPS et réseau à ouvrir). À reconsidérer si l'activité grandit.
- **Contrepartie** : les sauvegardes sont à notre charge (D5).

### D5. Sauvegardes : trois niveaux — Pris

- **Choix** : `pg_dump` chaque nuit (14 jours sur le VPS, `deploy/backup.sh`), copie hors du
  serveur dans un bucket Object Storage (rclone), instantanés automatiques du VPS.
- **Pourquoi** : une sauvegarde sur le même disque ne protège pas d'une perte du serveur ; les
  contrats et factures doivent être conservés 10 ans.
- **À faire une fois** : tester une restauration avant le lancement (guide §7).

### D6. Migrations et premier admin : une étape `tools` dans le Dockerfile — Pris

- **Choix** : une image `tools` (outils complets : Prisma, tsx) lancée à la demande :
  `prisma migrate deploy` avant chaque mise à jour, `npm run make-admin` pour le premier admin
  (`scripts/make-admin.ts`, inscrit au journal d'audit).
- **Écartés** :
  - _Migrer au démarrage de l'app_ : deux démarrages simultanés migreraient en même temps, et
    une migration ratée empêcherait le site de redémarrer.
  - _Ajouter Prisma à l'image du site_ : image plus lourde et plus exposée, pour une commande
    lancée quelques fois par an.
  - _Créer l'admin en SQL à la main_ : pas de trace dans le journal d'audit, risque d'erreur.

### D7. E-mails : boîte OVHcloud du domaine, en SMTP — À valider

- **Choix** : `ssl0.ovh.net:465` avec `no-reply@locali.re`, SPF, DKIM et DMARC dans le DNS.
- **Écarté pour l'instant** : _service transactionnel_ (Brevo, recommandé par `docs/email.md`) :
  meilleure délivrabilité et suivi, mais un fournisseur et un contrat de traitement de plus.
- **Pourquoi** : le volume d'une agence (quelques dizaines d'e-mails par jour) tient dans une
  boîte mail ; un seul fournisseur. Passer à Brevo = changer 4 variables, sans code.

### D8. Photos : Object Storage OVHcloud — Pris

- **Choix** : bucket privé en France, via l'API S3 déjà utilisée par l'app.
- **Écarté** : _Scaleway_ (cité par `docs/storage.md`) : équivalent, mais un fournisseur de plus.

## Interface (12 novembre 2026)

### D9. Skills de design — Pris

- **Installés** (guides seulement, sans hook ni script) : `frontend-design` (Anthropic),
  `web-design-guidelines` (Vercel, règles figées en local avec une note pour la typographie
  française), `fixing-accessibility` et `fixing-motion-performance` (ibelick, MIT).
- **Écartés** : _Taste Skill_ (lance un script Node + Chrome à chaque réponse ; ses règles
  interdisent d'afficher RCS et TVA, que les mentions légales exigent), _impeccable_ (agents,
  hooks, scripts), _baseline-ui_ (impose `clsx`, `tailwind-merge`, `motion`).

## Organisation du travail (12 novembre 2026)

### D10. Une branche par lot — Pris

- `feat/back-office-and-online-booking` (PR #1), puis `feat/insurance-data-export`, puis
  `feat/ovh-deploy-and-ui-fixes`, chacune partant de la précédente, pour ne pas grossir la PR #1
  en cours de relecture.

### D11. Deux sessions Claude sur le même dossier — Pris

- Une seule session modifie les fichiers à la fois : l'autre s'arrête et passe la main
  (l'assurance a été terminée par l'autre session). Deux serveurs de dev ne peuvent pas partager
  le même dossier `.next`.

## Décisions du porteur

Rien n'est codé tant qu'elles ne sont pas tranchées. Ma recommandation est indiquée, pas appliquée.

| #   | Question                                                             | Recommandation                                                                                                            | Statut     |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| P1  | Annulation par le client : délais, remboursement                     | Gratuite jusqu'à 48 h avant le départ, ensuite le premier jour retenu ; à valider avec le juriste                         | En attente |
| P2  | Garder un scan du permis ?                                           | Non : seulement les informations et le contrôle de l'original au comptoir (moins de données sensibles, pas d'AIPD lourde) | En attente |
| P3  | Paiement de la location en ligne ?                                   | Pas au lancement : caution en ligne, paiement au comptoir (déjà codé)                                                     | En attente |
| P4  | E-mail de contact RGPD                                               | `rgpd@locali.re` (alias de la boîte du gérant)                                                                            | En attente |
| P5  | Informations de la société (`legal-info.ts`)                         | À remplir depuis le Kbis : **bloquant avant la première vraie commande**                                                  | En attente |
| P6  | Fournisseur e-mail                                                   | Boîte OVHcloud au lancement (D7), Brevo si le volume grandit                                                              | À valider  |
| P7  | Heures d'ouverture, catégories de la flotte, coordonnées de l'agence | Les fournir : elles alimentent la recherche, les filtres et le pied de page                                               | En attente |
| P8  | Police de titres, logo pour fond sombre                              | Une police de titres distincte de Poppins ; logo en SVG                                                                   | En attente |
