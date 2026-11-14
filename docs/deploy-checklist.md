# Mise en ligne de locali.re — liste à cocher

Version courte de [deploy-ovh.md](deploy-ovh.md) (détails et commandes complètes là-bas).
E-mails : **Google Workspace** (MX `smtp.google.com`), pas de boîte mail OVH.

## 1. À commander

- [ ] **VPS-2** OVHcloud (4 vCore, 8 Go RAM, 75 Go) — localisation France, **Ubuntu LTS** sans application
- [ ] Clé SSH : `ssh-keygen -t ed25519` sur le PC, coller `~/.ssh/id_ed25519.pub` à la commande
- [ ] **Object Storage** (Public Cloud) : buckets privés `locali-photos` et `locali-backups`, région France
- [ ] Utilisateur S3 limité à ces deux buckets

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
- [ ] `dc build`, `dc up -d db`, `dc run --rm tools`, `dc up -d`
- [ ] https://locali.re s'ouvre avec le cadenas

## 7. Après

- [ ] Premier admin : inscription, puis `dc run --rm tools npm run make-admin -- <e-mail>`
- [ ] Cron : sauvegarde, purge RGPD, copie rclone ; tester une restauration
- [ ] Google sign-in : ajouter `https://locali.re/api/auth/callback/google`
- [ ] Stripe : clés de test, webhook `https://locali.re/api/stripe/webhook`, puis clés réelles
- [ ] Infos société dans `src/lib/legal-info.ts` (**bloquant avant la première vraie commande**)
- [ ] Vérifications finales : [deploy-ovh.md §10](deploy-ovh.md#10-vérifications-après-la-mise-en-ligne)
