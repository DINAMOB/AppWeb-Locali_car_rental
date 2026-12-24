# Mise en ligne chez OVHcloud (locali.re)

Un seul serveur (VPS) fait tout tourner avec Docker : le site, la base PostgreSQL et Caddy, qui
gère le HTTPS. Les photos vont dans un bucket Object Storage, les e-mails passent par le
Google Workspace du domaine (déjà en place : MX `smtp.google.com`). Les choix et leurs alternatives sont expliqués dans
[docs/decisions.md](decisions.md).

```
Internet ──443──> Caddy (HTTPS, certificats automatiques)
                    └──> app (Next.js, port 3000, non exposé)
                           ├──> db (PostgreSQL 18, non exposé, volume db-data)
                           ├──> Object Storage OVHcloud (photos, bucket privé)
                           └──> smtp.gmail.com (e-mails, Google Workspace)
```

Fichiers concernés : [`docker-compose.prod.yml`](../docker-compose.prod.yml),
[`deploy/Caddyfile`](../deploy/Caddyfile), [`deploy/env.production.example`](../deploy/env.production.example),
[`deploy/backup.sh`](../deploy/backup.sh), [`deploy/restore-test.sh`](../deploy/restore-test.sh),
[`deploy/check-server.sh`](../deploy/check-server.sh), [`deploy/env.ops.example`](../deploy/env.ops.example), l'étape `tools` du [`Dockerfile`](../Dockerfile).

## 1. Commander chez OVHcloud

| Service        | Choix                                                                                     | Pourquoi                                                                                                                                                                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VPS            | 2 vCPU, **4 Go de RAM** minimum, Ubuntu LTS, centre de données en France                  | La construction de l'image Next demande ~3 Go ; RGPD (UE)                                                                                                                                                                                                                                                            |
| Object Storage | Un bucket **privé** `locali-photos` dans une région France, et un second `locali-backups` | Photos des états des lieux ; copie des sauvegardes hors du VPS. **Facultatif au départ** : sans bucket, les photos restent sur le VPS (volume `photos`, `STORAGE_DIR=/data/photos`), archivées chaque nuit par `deploy/backup.sh`. Passer au bucket plus tard = copier le dossier dans le bucket puis remplir `S3_*` |
| E-mail         | Alias `no-reply@locali.re` dans le Google Workspace existant (rien à commander)           | Envoi des e-mails du site (comptes, réservations)                                                                                                                                                                                                                                                                    |
| Domaine        | `locali.re`, zone DNS gérée chez OVHcloud                                                 | —                                                                                                                                                                                                                                                                                                                    |

Option du VPS à activer : les **sauvegardes automatiques** (instantané du disque), en plus des
sauvegardes chiffrées de la base décrites au §7. Supervision externe : §7 bis.

Pour l'Object Storage, créer un utilisateur S3 qui n'a accès qu'au bucket des photos, et noter sa
clé d'accès, son secret, la région et l'adresse (endpoint) S3 affichées dans l'espace client. Le bucket
des sauvegardes a **son propre utilisateur, en écriture seule** (§7), de préférence dans une autre région
que le VPS.

## 2. DNS de locali.re

Dans la zone DNS du domaine :

| Type  | Nom    | Valeur                   |
| ----- | ------ | ------------------------ |
| A     | (vide) | IPv4 du VPS              |
| AAAA  | (vide) | IPv6 du VPS (si fournie) |
| CNAME | www    | `locali.re.`             |

Supprimer l'ancien `A www` et le `TXT www "3|welcome"` (page d'attente OVH) : un CNAME ne
peut pas cohabiter avec un autre enregistrement sur le même nom.

Pour que les e-mails n'arrivent pas en spam : **garder** les enregistrements **MX** et **SPF**
de Google, activer **DKIM** dans la console d'administration Google (Applications → Gmail →
Authentifier les e-mails) et copier son `TXT google._domainkey` ici, puis ajouter un
enregistrement DMARC `TXT _dmarc "v=DMARC1; p=quarantine; rua=mailto:<adresse qui reçoit>@locali.re"`.

Côté Google : créer l'alias `no-reply@locali.re` sur un compte, activer la validation en deux
étapes de ce compte et générer un **mot de passe d'application** (`SMTP_PASSWORD`). `SMTP_USER`
est l'adresse du compte qui porte l'alias. Liste complète : [deploy-checklist.md](deploy-checklist.md).

Attendre que `locali.re` réponde avec l'IP du VPS (`ping locali.re`) avant l'étape 5 : Caddy en a
besoin pour obtenir le certificat HTTPS.

## 3. Préparer le serveur

Connecté en SSH avec l'utilisateur fourni par OVHcloud :

```bash
sudo apt update && sudo apt upgrade -y
# Pare-feu : SSH, HTTP (pour le certificat et la redirection), HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw enable
# Docker (dépôt officiel)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"   # puis se déconnecter et se reconnecter
```

Désactiver la connexion SSH par mot de passe une fois la clé SSH en place
(`PasswordAuthentication no` dans `/etc/ssh/sshd_config`).

## 4. Code et configuration

```bash
sudo mkdir -p /srv/locali && sudo chown "$USER" /srv/locali
git clone <adresse du dépôt> /srv/locali   # clé de déploiement en lecture seule sur GitHub
cd /srv/locali
cp deploy/env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Dans `.env.production` : générer chaque secret avec `openssl rand -hex 32` (`POSTGRES_PASSWORD`,
`BETTER_AUTH_SECRET`, `CRON_SECRET`, `CALENDAR_FEED_SECRET`), renseigner le compte Google et son
mot de passe d'application, les accès Object Storage, les clés VAPID des alertes sur téléphone
(`npx web-push generate-vapid-keys`, sans elles les alertes partent par e-mail seulement) et, plus tard,
Stripe. Ce fichier ne quitte jamais le serveur.

Raccourci utilisé dans la suite :

```bash
alias dc='docker compose -f docker-compose.prod.yml --env-file .env.production'
```

## 5. Premier lancement

```bash
dc build                        # images app et tools (quelques minutes)
dc up -d db                     # la base d'abord
dc run --rm tools               # applique les migrations (prisma migrate deploy)
dc up -d                        # app + Caddy ; le certificat HTTPS arrive en ~30 s
dc logs -f caddy app            # Ctrl+C pour quitter
```

Ouvrir https://locali.re : la page d'accueil doit s'afficher, avec le cadenas.

## 6. Propriétaire et administrateurs

1. Créer son compte normalement sur https://locali.re/fr/sign-up et confirmer l'e-mail.
2. Sur le serveur : `dc run --rm tools npm run make-owner -- votre@adresse.fr`. Le propriétaire a tous
   les droits et il est le seul à gérer l'équipe. S'il y en avait déjà un, il devient admin avec tous les droits.
3. Se reconnecter : la double authentification est demandée avant d'entrer dans `/admin`.

Les admins se nomment ensuite depuis `/admin/users` (« Ajouter à l'équipe »), puis le propriétaire coche
leurs droits par domaine. `npm run make-admin -- <e-mail>` nomme un admin avec tous les droits depuis la
console. Chaque changement est inscrit au journal d'audit.

**Développeur** : un seul compte, qui a tous les droits du propriétaire plus `/developer` (signalements,
mode maintenance), mais ne fonctionne qu'à travers le VPN (section 11), où il s'ouvre sans mot de passe.
Créé depuis la console : `dc run --rm tools npm run create-account -- dev@locali.invalid "Développeur"`,
puis `dc run --rm tools npm run make-developer -- dev@locali.invalid`.

## 7. Tâches planifiées (cron)

`crontab -e` sur le serveur (heures en UTC ; 23 h UTC = 3 h à La Réunion) :

```cron
# Sauvegarde chiffrée de la base et des photos, copie hors du serveur, battement de supervision
0 23 * * * bash /srv/locali/deploy/backup.sh >> /srv/locali-backups/backup.log 2>&1
# Purge RGPD des données expirées (docs/legal.md §4)
30 23 * * * curl -fsS -X POST -H "Authorization: Bearer $(grep ^CRON_SECRET= /srv/locali/.env.production | cut -d'"' -f2)" https://locali.re/api/cron/purge > /dev/null
# Toutes les 15 min : réservations caduques (docs/payments.md), rappels de caution et comptes
# dont la suppression programmée (48 h) est échue. Battement : CRON_BOOKINGS_PING_URL (§7 bis)
*/15 * * * * curl -fsS -X POST -H "Authorization: Bearer $(grep ^CRON_SECRET= /srv/locali/.env.production | cut -d'"' -f2)" https://locali.re/api/cron/bookings > /dev/null
# Toutes les heures : disque presque plein, certificat HTTPS proche de l'échéance (§7 bis)
5 * * * * bash /srv/locali/deploy/check-server.sh >> /srv/locali-backups/check.log 2>&1
```

Créer le dossier de sauvegarde une fois : `sudo mkdir -p /srv/locali-backups && sudo chown "$USER" /srv/locali-backups`.
Outils : `sudo apt install age rclone`.

### Sauvegardes (D58)

`deploy/backup.sh` fait chaque nuit :

1. un `pg_dump` de la base, relu pour vérifier qu'il est lisible, gardé **14 jours** dans
   `/srv/locali-backups` (en clair : il est à côté de la base, rien de plus à voler) ;
2. une archive des photos gardées sur le serveur (presque vide quand elles sont dans un bucket), **1 an** (une archive complète par nuit : surveiller la place disque) ;
3. une copie de chacun **chiffrée avec age** (clé publique), envoyée dans un bucket S3 **d'un autre
   fournisseur ou d'une autre région que le serveur** : `daily/` chaque nuit, `monthly/` le 1er du mois ;
4. un battement vers la supervision : réussite, ou `/fail` au moindre échec (copie hors serveur non
   configurée comprise).

Un fichier non envoyé reste dans `/srv/locali-backups/outbox` et part la nuit suivante.

**Clés de chiffrement** (une fois, sur le PC du développeur, pas sur le serveur) :

```bash
age-keygen -o locali-backup-dev.key        # affiche « Public key: age1... »
age-keygen -o locali-backup-proprio.key    # seconde clé, remise au propriétaire (imprimée ou clé USB au coffre)
```

Les deux clés **publiques** vont dans `BACKUP_AGE_RECIPIENTS` ; les fichiers `.key` (clés privées) ne vont
**jamais** sur le serveur ni dans le dépôt. Chacune ouvre seule toutes les copies : en perdre une ne fait rien
perdre. Les perdre toutes les deux rend les copies illisibles.

**Bucket des copies** (exemple : OVHcloud Object Storage, bucket privé `locali-backups` ; tout stockage
compatible S3 convient, idéalement hors du centre de données du VPS) :

- un utilisateur S3 **réservé à ce bucket**, qui ne peut qu'écrire si le fournisseur le permet. Chez OVHcloud :
  Public Cloud → Object Storage → Utilisateurs → « Importer une politique (JSON) » :

  ```json
  {
    "Statement": [
      {
        "Sid": "WriteOnlyBackups",
        "Effect": "Allow",
        "Action": ["s3:PutObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
        "Resource": ["arn:aws:s3:::locali-backups/*"]
      }
    ]
  }
  ```

  Un voleur du serveur ne peut alors ni lire ni effacer les copies. Activer aussi le **versionnage** du bucket
  si le fournisseur le propose : une copie écrasée reste récupérable.

- **Rétention** (30 jours quotidiens, 12 mois mensuels) par règles de cycle de vie du bucket, posées une fois
  avec une clé d'administration, depuis le PC :

  ```bash
  aws s3api put-bucket-lifecycle-configuration --endpoint-url <endpoint> --bucket locali-backups \
    --lifecycle-configuration '{"Rules":[
      {"ID":"daily","Status":"Enabled","Filter":{"Prefix":"daily/"},"Expiration":{"Days":30},"NoncurrentVersionExpiration":{"NoncurrentDays":30}},
      {"ID":"monthly","Status":"Enabled","Filter":{"Prefix":"monthly/"},"Expiration":{"Days":366},"NoncurrentVersionExpiration":{"NoncurrentDays":30}}]}'
  ```

  Fournisseur sans cycle de vie : `BACKUP_REMOTE_PRUNE="true"` et une clé autorisée à lister et supprimer
  (`s3:ListBucket`, `s3:DeleteObject` en plus) ; le script efface alors lui-même les copies trop anciennes.

**Réglages** : `cp deploy/env.ops.example .env.ops && chmod 600 .env.ops`, puis remplir `BACKUP_AGE_RECIPIENTS`,
les `BACKUP_S3_*` (endpoint, région, bucket, clé de l'utilisateur ci-dessus) et les URL de supervision (§7 bis).
Ce fichier n'est lu que par les scripts du serveur, jamais par l'application. Essai : `bash deploy/backup.sh`,
puis `tail /srv/locali-backups/backup.log` et le bucket (`daily/` contient deux fichiers `.age`).

**Tester une restauration** (avant le lancement, puis chaque trimestre) : `deploy/restore-test.sh` déchiffre
une copie, la restaure dans une base PostgreSQL jetable (conteneur sans réseau, supprimé à la fin) et vérifie
qu'elle contient comptes, véhicules et migrations. La base en ligne n'est jamais touchée.

1. Télécharger une copie de `daily/` (console du fournisseur, ou rclone avec une clé **en lecture**, sur le PC).
2. Sur le serveur, la clé privée en mémoire seulement :
   ```bash
   install -m 600 /dev/null /dev/shm/backup.key && nano /dev/shm/backup.key   # coller la clé privée
   bash deploy/restore-test.sh -i /dev/shm/backup.key locali-<date>.dump.age
   bash deploy/restore-test.sh -i /dev/shm/backup.key locali-photos-<date>.tar.gz.age
   shred -u /dev/shm/backup.key
   ```
   Ou sur le PC (Git Bash, Docker Desktop, `winget install FiloSottile.age`), sans rien copier sur le serveur.
3. Attendu : les comptages, la dernière réservation et la dernière migration, puis `RESTORE TEST OK`.

**Restaurer pour de bon** (site en maintenance, §8) depuis une copie locale :

```bash
dc exec -T db pg_restore -U locali -d locali --clean --if-exists < /srv/locali-backups/<fichier>.dump
```

Depuis une copie hors serveur : `age -d -i /dev/shm/backup.key <fichier>.dump.age > /srv/locali-backups/<fichier>.dump`,
puis la même commande.

## 7 bis. Supervision

Trois alertes, par un service extérieur au serveur (un serveur arrêté ne prévient personne). Exemples :
[UptimeRobot](https://uptimerobot.com) ou [Better Stack](https://betterstack.com) pour la disponibilité,
[Healthchecks.io](https://healthchecks.io) pour les battements ; offres gratuites suffisantes au départ, SMS
souvent payant (l'application mobile du service envoie des notifications gratuites).

1. **Site disponible** : moniteur HTTP(S) sur `https://locali.re/api/health`, **toutes les 5 minutes**, alerte
   si la réponse n'est pas `200` avec le mot `ok` (mot-clé), après 2 échecs. La route interroge la base (3 s
   au plus) et répond `503 unavailable` sinon, sans aucun détail. Contacts : e-mail du développeur et du
   propriétaire, SMS ou application pour le développeur. Activer l'alerte d'expiration du certificat si le
   service la propose.
2. **Sauvegarde de la nuit** : un « check » Healthchecks, période 1 jour, délai de grâce 2 h. Son URL
   (`https://hc-ping.com/<uuid>`) dans `BACKUP_PING_URL` de `.env.ops`. Alerte si aucun battement (cron arrêté,
   serveur éteint) ou si la sauvegarde appelle `/fail`.
3. **Tâche des réservations** (`/api/cron/bookings`) : un check, période 15 min, grâce 15 min. URL dans
   `CRON_BOOKINGS_PING_URL` de `.env.production`, puis `dc up -d`. L'application appelle l'URL à la fin de
   chaque passage, `/fail` si une étape a échoué ; un moniteur injoignable ne fait jamais échouer la tâche.
4. **Disque et certificat** (facultatif, recommandé) : un check, période 1 h, grâce 1 h ; URL dans
   `SERVER_PING_URL` de `.env.ops`. `deploy/check-server.sh` envoie `/fail` (avec la raison) si un disque
   dépasse `DISK_ALERT_PERCENT` (85 %) ou si le certificat expire dans moins de `CERT_ALERT_DAYS` (14 jours :
   Caddy renouvelle à 30 jours, le renouvellement échoue donc).

Pendant une intervention avec l'application arrêtée (§8, « Application arrêtée »), mettre le moniteur de
disponibilité en pause.

## 8. Mettre à jour le site

```bash
cd /srv/locali && git pull
dc build
dc --profile tools build tools   # le conteneur des migrations (profil à part : pas reconstruit par « dc build »)
bash deploy/backup.sh pre-migration   # copie de la base juste avant les migrations (gardée 14 jours ici)
dc run --rm tools     # nouvelles migrations, s'il y en a
dc restart caddy      # si deploy/Caddyfile a changé
dc up -d              # remplace l'app (et Caddy si deploy/caddy/Dockerfile a changé) ; quelques secondes d'interruption
docker image prune -f
```

Caddy est construit avec le module de limite de débit (`deploy/caddy/Dockerfile`) : un visiteur trop
rapide reçoit `429`. Seuils dans `deploy/Caddyfile` (`rate_limit`). Envois de plus de 1 Mo refusés
hors `/admin`. Limites mémoire/CPU des conteneurs dans `docker-compose.prod.yml`.

Pendant une mise à jour, personne n'a rien à faire : la page suivante ouverte charge la nouvelle
version, et un formulaire en cours de saisie s'envoie normalement après le déploiement, à condition
que `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` soit rempli dans `.env.production` (une fois pour toutes,
`openssl rand -base64 32`, ne plus le changer).

Revenir en arrière : `git checkout <commit précédent>`, puis les mêmes commandes. Une migration
déjà appliquée ne s'annule pas toute seule : restaurer la copie `locali-pre-migration-<date>.dump`
(§7, « Restaurer pour de bon ») si elle a abîmé des données.

**Maintenance.** Pendant `dc up -d`, Caddy affiche la page « Site en maintenance »
(`deploy/maintenance/index.html`) au lieu d'une erreur. Pour une intervention plus longue :

- **Sans arrêter le site** : `/developer` (compte développeur). Les clients voient la page de
  maintenance et ne peuvent plus réserver ; l'équipe garde l'administration.
- **Application arrêtée** (restauration de la base…) : `touch /srv/locali/deploy/maintenance/on`
  montre la page à tout le monde, `rm /srv/locali/deploy/maintenance/on` rouvre. Après une
  modification du `Caddyfile` : `dc restart caddy`.

## 9. Brancher les services externes

| Service | À faire                                                                                                                             |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Stripe  | Webhook vers `https://locali.re/api/stripe/webhook` (événements : `docs/payments.md`), clés dans `.env.production`, puis `dc up -d` |
| Google  | Ajouter `https://locali.re/api/auth/callback/google` aux URI autorisées (`docs/google-sign-in.md`)                                  |
| Agenda  | Le flux Google Agenda s'affiche dans `/admin` une fois `CALENDAR_FEED_SECRET` rempli                                                |

## 9 bis. Modifier `.env.production`

Les réglages du site (mots de passe des services, clés Stripe et Google, informations légales) sont
dans `/srv/locali/.env.production`, jamais dans le dépôt.

```bash
ssh ubuntu@51.255.35.111
cd /srv/locali
cp .env.production ~/env.production.$(date +%Y%m%d-%H%M)   # copie de secours
nano .env.production
```

Dans `nano` : flèches pour se déplacer, modifier la valeur entre guillemets
(`LEGAL_HOST_PHONE="+33 9 72 10 10 07"`), puis **Ctrl+O**, **Entrée** (enregistrer) et **Ctrl+X**
(quitter). Une ligne qui commence par `#` est ignorée.

Appliquer :

```bash
dc up -d              # recrée les conteneurs dont les réglages ont changé (quelques secondes)
dc logs --tail 30 app # en cas d'erreur, la variable fautive est nommée ici
```

Si le site ne repart pas, remettre la copie : `cp ~/env.production.<date> .env.production` puis
`dc up -d`. Ne jamais coller le contenu du fichier dans un ticket, un e-mail ou un chat.

## 9 ter. Google Agenda en direct

Avec le flux (`CALENDAR_FEED_SECRET`, « À partir de l'URL »), c'est Google qui relit l'agenda, quand il
veut : **plusieurs heures** (jusqu'à environ 24 h) entre une réservation et son apparition. Avec l'API,
c'est le site qui écrit dans l'agenda :

| Étape                                                       | Délai                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------ |
| Le site voit le changement (réservation, signature, dates…) | 10 secondes au plus                                    |
| Écriture dans Google Agenda                                 | 1 à 2 secondes                                         |
| Affichage sur ordinateur (calendar.google.com)              | immédiat (recharger la page)                           |
| Affichage sur téléphone (appli Google Agenda)               | prochaine synchronisation, souvent < 1 min             |
| Si Google ne répond pas                                     | nouvel essai 5 minutes après, puis à chaque changement |

Mise en place (une fois, 15 minutes) :

1. https://console.cloud.google.com : choisir le projet de la connexion Google (ou en créer un),
   **API et services → Bibliothèque → Google Calendar API → Activer**.
2. **IAM et administration → Comptes de service → Créer** (nom : `locali-agenda`, aucun rôle).
   Ouvrir le compte, **Clés → Ajouter une clé → JSON** : un fichier se télécharge. Le garder hors du
   dépôt, le supprimer une fois les valeurs recopiées.
3. Google Agenda (compte de l'agence) : créer un agenda « Locali : flotte » (Autres agendas, +, Créer).
   Dans ses paramètres : **Partager avec des personnes → Ajouter** l'adresse du compte de service
   (`…@….iam.gserviceaccount.com`), droit **Apporter des modifications et gérer le partage** (sans le partage, la page
   `/admin/calendar` ne peut pas ajouter l'équipe : D43). Plus bas,
   **Intégrer l'agenda → ID de l'agenda** (`…@group.calendar.google.com`).
4. Dans `.env.production` (section 9 bis) :
   - `GOOGLE_CALENDAR_ID` : l'ID de l'agenda ;
   - `GOOGLE_CALENDAR_CLIENT_EMAIL` : `client_email` du fichier JSON ;
   - `GOOGLE_CALENDAR_PRIVATE_KEY` : `private_key` du fichier JSON, recopié tel quel sur une ligne
     entre guillemets (avec ses `\n`).
5. `dc up -d`. Sur `/admin` (onglet Aujourd'hui, « Google Agenda ») : « Dernière mise à jour de
   l'agenda : il y a quelques secondes ». Une erreur s'affiche en rouge et dans `dc logs app`
   (`[google-calendar]`).
6. Si l'équipe était abonnée au flux par URL, retirer cet abonnement dans Google Agenda : sinon chaque
   événement apparaît deux fois.

Le site n'écrit, ne modifie et ne supprime que ses propres événements (marqués) : ceux ajoutés à la
main dans le même agenda ne sont jamais touchés. Comme le flux, aucun nom ni téléphone de client.

## 10. Vérifications après la mise en ligne

- [ ] https://locali.re s'ouvre avec le cadenas, http:// et www redirigent vers https://locali.re
- [ ] Inscription : l'e-mail de confirmation arrive (et pas en spam)
- [ ] Admin : double authentification activée, `/admin` accessible
- [ ] Ajout d'une photo de véhicule : elle s'affiche (bucket privé, servie par le site)
- [ ] `/fr/legal` : l'hébergeur s'affiche ; les informations de la société sont remplies
      (`/admin/legal`, bloquant avant la première vraie commande)
- [ ] `crontab -l` liste les quatre tâches ; le lendemain, un fichier `.dump` existe dans
      `/srv/locali-backups` et deux fichiers `.age` dans `daily/` du bucket des sauvegardes
- [ ] Test de restauration réussi (`deploy/restore-test.sh`, §7) ; les quatre supervisions du §7 bis
      sont vertes, et une alerte de test arrive bien par e-mail et sur le téléphone
- [ ] Caution Stripe de test (clés `sk_test_`), puis passage aux clés réelles

## 11. VPN du développeur

Le compte développeur ne marche qu'à travers le VPN, et sans mot de passe : la clé WireGuard du poste
sert de preuve.

- `/developer` répond 404 hors du VPN (Caddy, plage `10.8.0.0/24`).
- Caddy ajoute aux requêtes venues du VPN l'en-tête `X-Locali-Vpn` avec `VPN_PROXY_SECRET`
  (`.env.production`, au moins 32 caractères) et le retire de toutes les autres. L'application le
  vérifie (`src/server/vpn.ts`).
- Tunnel actif, ouvrir https://locali.re/fr/developer ou `/fr/admin` : la session du développeur
  s'ouvre seule (`/api/auth/vpn-sign-in`). Elle ne vaut rien hors du VPN, même copiée.
- Par le VPN, le mode maintenance ne s'applique pas : le développeur voit le vrai site.
- `VPN_PROXY_SECRET` vide : le compte développeur est inutilisable en production.

- Serveur : WireGuard, interface `wg0` (`/etc/wireguard/wg0.conf`, 10.8.0.1, port UDP 51820 ouvert
  dans ufw), démarré au boot (`systemctl status wg-quick@wg0`). Pas de routage ni de NAT : le VPN
  ne sert qu'à joindre ce serveur.
- Poste du développeur (10.8.0.2) : application WireGuard, fichier `locali-dev.conf` (gardé hors
  du dépôt). `AllowedIPs` contient l'adresse publique du serveur : une fois le tunnel actif,
  locali.re est joint par le VPN et Caddy voit l'adresse 10.8.0.2.
- Ajouter un appareil : `wg genkey | tee x.key | wg pubkey`, ajouter un bloc `[Peer]` avec la clé
  publique et l'adresse suivante (10.8.0.3/32…), `sudo systemctl restart wg-quick@wg0`, donner le
  fichier à l'appareil puis effacer la clé privée du serveur.
- Retirer un appareil (perdu, volé) : supprimer son bloc `[Peer]` puis redémarrer `wg-quick@wg0`.
