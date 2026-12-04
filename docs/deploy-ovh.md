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
[`deploy/backup.sh`](../deploy/backup.sh), l'étape `tools` du [`Dockerfile`](../Dockerfile).

## 1. Commander chez OVHcloud

| Service        | Choix                                                                                     | Pourquoi                                                                                                                                                                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VPS            | 2 vCPU, **4 Go de RAM** minimum, Ubuntu LTS, centre de données en France                  | La construction de l'image Next demande ~3 Go ; RGPD (UE)                                                                                                                                                                                                                                                            |
| Object Storage | Un bucket **privé** `locali-photos` dans une région France, et un second `locali-backups` | Photos des états des lieux ; copie des sauvegardes hors du VPS. **Facultatif au départ** : sans bucket, les photos restent sur le VPS (volume `photos`, `STORAGE_DIR=/data/photos`), archivées chaque nuit par `deploy/backup.sh`. Passer au bucket plus tard = copier le dossier dans le bucket puis remplir `S3_*` |
| E-mail         | Alias `no-reply@locali.re` dans le Google Workspace existant (rien à commander)           | Envoi des e-mails du site (comptes, réservations)                                                                                                                                                                                                                                                                    |
| Domaine        | `locali.re`, zone DNS gérée chez OVHcloud                                                 | —                                                                                                                                                                                                                                                                                                                    |

Option du VPS à activer : les **sauvegardes automatiques** (instantané du disque), en plus des
sauvegardes de la base décrites au §7.

Pour l'Object Storage, créer un utilisateur S3 qui n'a accès qu'à ces deux buckets, et noter sa
clé d'accès, son secret, la région et l'adresse (endpoint) S3 affichées dans l'espace client.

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
mot de passe d'application, les accès Object Storage et, plus tard, Stripe. Ce fichier ne quitte jamais le serveur.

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
# Sauvegarde de la base, chaque nuit
0 23 * * * /srv/locali/deploy/backup.sh >> /srv/locali-backups/backup.log 2>&1
# Purge RGPD des données expirées (docs/legal.md §4)
30 23 * * * curl -fsS -X POST -H "Authorization: Bearer $(grep ^CRON_SECRET= /srv/locali/.env.production | cut -d'"' -f2)" https://locali.re/api/cron/purge > /dev/null
# Toutes les 15 min : réservations caduques (docs/payments.md), rappels de caution et comptes
# dont la suppression programmée (48 h) est échue
*/15 * * * * curl -fsS -X POST -H "Authorization: Bearer $(grep ^CRON_SECRET= /srv/locali/.env.production | cut -d'"' -f2)" https://locali.re/api/cron/bookings > /dev/null
```

Créer le dossier de sauvegarde une fois : `sudo mkdir -p /srv/locali-backups && sudo chown "$USER" /srv/locali-backups`.

**Copie hors du serveur** (indispensable : une sauvegarde sur le même disque disparaît avec lui).
Installer rclone (`sudo apt install rclone`), le configurer pour l'Object Storage
(`rclone config`, type « s3 », fournisseur « Other », avec l'endpoint et les clés du §1), puis
ajouter au crontab :

```cron
15 23 * * * rclone copy /srv/locali-backups ovh:locali-backups --max-age 48h
```

**Restaurer** une sauvegarde (à tester une fois avant le lancement) :

```bash
dc exec -T db pg_restore -U locali -d locali --clean --if-exists < /srv/locali-backups/<fichier>.dump
```

## 8. Mettre à jour le site

```bash
cd /srv/locali && git pull
dc build
dc --profile tools build tools   # le conteneur des migrations (profil à part : pas reconstruit par « dc build »)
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
déjà appliquée ne s'annule pas toute seule : restaurer la sauvegarde de la nuit si elle a abîmé
des données.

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
      `/srv/locali-backups` et dans le bucket `locali-backups`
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
