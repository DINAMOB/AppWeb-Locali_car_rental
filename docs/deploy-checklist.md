# Mise en ligne de locali.re — liste à cocher

Version courte de [deploy-ovh.md](deploy-ovh.md) (détails et commandes complètes là-bas).
E-mails : **Google Workspace** (MX `smtp.google.com`), pas de boîte mail OVH.

## 1. À commander

- [ ] **VPS-2** OVHcloud (4 vCore, 8 Go RAM, 75 Go) — localisation France, **Ubuntu LTS** sans application
- [ ] Clé SSH : `ssh-keygen -t ed25519` sur le PC, coller `~/.ssh/id_ed25519.pub` à la commande
- [ ] **Object Storage** (Public Cloud) : buckets privés `locali-photos` et `locali-backups`, région France
- [ ] Utilisateur S3 limité au bucket des photos ; un second, en écriture seule, pour `locali-backups` (§8)

## 2. À noter (ne jamais mettre dans le dépôt)

| Quoi                       | Où le trouver                         |
| -------------------------- | ------------------------------------- |
| IP (v4, et v6 si fournie)  | E-mail de livraison du VPS            |
| Utilisateur SSH            | E-mail de livraison du VPS            |
| Clé et secret S3           | Public Cloud → Object Storage → Users |
| Région et endpoint S3      | Page du bucket                        |
| Mot de passe d'application | Compte Google `no-reply@locali.re`    |

## 3. DNS (zone OVH de locali.re)

- [ ] `A locali.re` → IP du VPS (remplace `213.186.33.5`)
- [ ] Supprimer `A www` et `TXT www "3|welcome"`
- [ ] Ajouter `CNAME www` → `locali.re.`
- [ ] `AAAA locali.re` → IPv6 du VPS (si fournie)
- [ ] Facultatif : supprimer `TXT "1|www.locali.re"` et `CNAME ftp`
- [ ] **Garder** NS, MX, SPF Google, `google-site-verification`
- [ ] `ping locali.re` répond avec l'IP du VPS

## 4. Google Workspace du client

Accès nécessaire : un compte **super-administrateur** du Workspace (ou le client fait les étapes).

E-mails envoyés par le site :

- [ ] Alias `no-reply@locali.re` sur un compte existant (gratuit) ou compte dédié (payant)
- [ ] L'alias apparaît dans Gmail → Paramètres → Comptes → « Envoyer des e-mails en tant que »
- [ ] Validation en deux étapes sur ce compte, puis **mot de passe d'application**
      (si refusé : console admin → Sécurité → autoriser les mots de passe d'application)
- [ ] DKIM : console admin → Applications → Gmail → Authentifier les e-mails → générer, ajouter le
      `TXT google._domainkey` chez OVH, puis cliquer « Démarrer l'authentification »
- [ ] `TXT _dmarc` : `v=DMARC1; p=quarantine; rua=mailto:<adresse qui reçoit>@locali.re`

Connexion avec Google et agenda ([google-sign-in.md](google-sign-in.md)) :

- [ ] Projet Google Cloud créé **avec le compte du client** (pas un compte personnel)
- [ ] Écran de consentement « Externe », identifiants OAuth, URI `https://locali.re/api/auth/callback/google`
- [ ] Agenda de l'agence : s'abonner au flux affiché dans `/admin` (Google Agenda → Autres agendas → À partir de l'URL)

## 5. Qonto (banque du client)

Le site ne se connecte pas à Qonto : la banque reçoit l'argent de Stripe et paie les services.

- [ ] **Stripe** au nom de la société (SIREN, dirigeant, pièce d'identité), versements vers l'**IBAN Qonto**
      (Stripe → Paramètres → Comptes bancaires)
- [ ] **OVHcloud** : compte au nom de la société, moyen de paiement = carte Qonto (virtuelle dédiée
      conseillée) ou prélèvement SEPA sur l'IBAN Qonto
- [ ] **Google Workspace** : même chose (Facturation → Moyens de paiement)
- [ ] Factures OVH, Google et Stripe rattachées aux opérations dans Qonto (justificatifs pour le comptable)
- [ ] Paiements au comptoir (carte, espèces, virement) : saisis dans le back-office, rapprochés avec Qonto

## 6. Serveur

- [ ] Mises à jour, pare-feu (22, 80, 443), Docker — [deploy-ovh.md §3](deploy-ovh.md#3-préparer-le-serveur)
- [ ] Clé de déploiement GitHub (lecture seule), `git clone` dans `/srv/locali`
- [ ] `.env.production` rempli (`chmod 600`) :
  - 4 secrets `openssl rand -hex 32` : `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `CRON_SECRET`, `CALENDAR_FEED_SECRET`
  - E-mail : `SMTP_HOST="smtp.gmail.com"`, `SMTP_PORT="465"`, `SMTP_USER=<adresse du compte qui porte l'alias>`, `SMTP_PASSWORD=<mot de passe d'application>`, `MAIL_FROM="Locali <no-reply@locali.re>"`
  - Les 5 valeurs S3
  - `TRUSTED_PROXY_HOPS="1"` (Caddy devant l'app) : **obligatoire**, l'app refuse de démarrer sans. À ajouter aussi à
    un `.env.production` existant avant de mettre à jour vers cette version
  - Alertes sur téléphone : `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`), sinon alertes par e-mail seulement
- [ ] `dc build`, `dc up -d db`, `dc run --rm tools`, `dc up -d`
- [ ] https://locali.re s'ouvre avec le cadenas

## 7. Après

- [ ] Propriétaire : inscription, puis `dc run --rm tools npm run make-owner -- <e-mail>`
- [ ] Sauvegardes chiffrées, supervision et test de restauration : §8 ci-dessous
- [ ] Google sign-in : ajouter `https://locali.re/api/auth/callback/google`
- [ ] Stripe : clés de test, webhook `https://locali.re/api/stripe/webhook`, puis clés réelles
- [ ] Infos société dans `/admin/legal` (**bloquant avant la première vraie commande**)
- [ ] Vérifications finales : [deploy-ovh.md §10](deploy-ovh.md#10-vérifications-après-la-mise-en-ligne)

## 8. À faire sur le serveur (sauvegardes chiffrées et supervision)

Détails : [deploy-ovh.md §7 et §7 bis](deploy-ovh.md#7-tâches-planifiées-cron), décision D58.

1. [ ] Sur le PC : `age-keygen` deux fois (clé du développeur, clé du propriétaire). Garder les clés
       **privées** hors du serveur (gestionnaire de mots de passe ; copie imprimée ou clé USB au coffre pour le propriétaire)
2. [ ] Bucket des sauvegardes privé, utilisateur S3 **à lui seul, en écriture seule** (politique JSON du guide),
       versionnage activé si proposé
3. [ ] Règles de cycle de vie : `daily/` 30 jours, `monthly/` 366 jours (sinon `BACKUP_REMOTE_PRUNE="true"`)
4. [ ] `sudo apt install age rclone`, dossier `/srv/locali-backups` (commande du guide §7)
5. [ ] `cp deploy/env.ops.example .env.ops && chmod 600 .env.ops` : `BACKUP_AGE_RECIPIENTS` (les deux clés
       publiques), `BACKUP_S3_*`
6. [ ] Supervision (Healthchecks.io ou équivalent) : checks « sauvegarde » (1 jour, grâce 2 h), « réservations »
       (15 min), « serveur » (1 h) ; URL dans `BACKUP_PING_URL`, `SERVER_PING_URL` (`.env.ops`) et
       `CRON_BOOKINGS_PING_URL` (`.env.production`, puis `dc up -d`)
7. [ ] Moniteur de disponibilité : `https://locali.re/api/health` toutes les 5 min, mot-clé `ok`, alerte
       e-mail + SMS/application au développeur, e-mail au propriétaire
8. [ ] `crontab -e` : les quatre lignes du guide (sauvegarde, purge, réservations, contrôle du serveur)
9. [ ] `bash deploy/backup.sh` à la main : `backup done` dans le journal, deux `.age` dans `daily/`,
       check « sauvegarde » vert
10. [ ] Test de restauration : `deploy/restore-test.sh -i <clé privée> <copie .age>` → `RESTORE TEST OK`
        (puis chaque trimestre)
11. [ ] Alerte de test reçue : arrêter l'app (`dc stop app`) quelques minutes, puis `dc up -d`
