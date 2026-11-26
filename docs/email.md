# Envoi d'e-mails (SMTP)

Locali envoie ses e-mails par SMTP standard (bibliothèque `nodemailer`). N'importe quel
fournisseur convient ; on en change en modifiant les variables d'environnement, sans toucher
au code.

## En local : Mailpit

`npm run setup` (ou `npm run db:up`) démarre **Mailpit** avec la base. Mailpit attrape tous
les e-mails envoyés par l'application : rien ne part vers une vraie boîte.

- Boîte de réception : http://localhost:8025
- Réglages (déjà dans `.env.example`) : `SMTP_HOST=localhost`, `SMTP_PORT=1025`, sans identifiants.
- Tester : `npm run email:test -- vous@example.com` (ajouter `en` pour la version anglaise).

Sans `SMTP_HOST`, l'application n'envoie rien en développement et écrit seulement le
destinataire et le sujet dans la console. En production, l'envoi échoue avec une erreur :
une configuration manquante ne doit pas faire disparaître des e-mails clients sans bruit.

## En production

| Variable        | Exemple                       | Rôle                                                     |
| --------------- | ----------------------------- | -------------------------------------------------------- |
| `SMTP_HOST`     | `smtp-relay.brevo.com`        | Serveur SMTP du fournisseur                              |
| `SMTP_PORT`     | `587`                         | `587` (STARTTLS) ou `465` (TLS dès la connexion)         |
| `SMTP_USER`     | identifiant fourni            | Avec `SMTP_PASSWORD`, ou aucun des deux                  |
| `SMTP_PASSWORD` | clé SMTP fournie              | Secret : jamais dans le dépôt                            |
| `MAIL_FROM`     | `Locali <no-reply@locali.re>` | Expéditeur ; obligatoire dès que `SMTP_HOST` est défini  |
| `MAIL_REPLY_TO` | `contact@locali.re`           | Facultatif : adresse qui reçoit les réponses des clients |

Après configuration : `npm run email:test -- votre-adresse@…` depuis une machine qui a ces
variables.

### Avec Google Workspace (configuration de Locali)

Les adresses `contact@locali.re` et `no-reply@locali.re` sont des alias d'un même compte Google.

1. Sur ce compte : activer la validation en deux étapes, puis créer un **mot de passe d'application**
   (myaccount.google.com → Sécurité → Mots de passe des applications). C'est lui, pas le mot de passe
   du compte, qui va dans `SMTP_PASSWORD`.
2. Dans Gmail, vérifier que `no-reply@locali.re` figure dans **Paramètres → Comptes → Envoyer des
   e-mails en tant que** ; sinon Google remplace l'expéditeur par l'adresse principale.
3. `.env.production` :
   `SMTP_HOST="smtp.gmail.com"`, `SMTP_PORT="465"`, `SMTP_USER="<adresse principale du compte>"`,
   `SMTP_PASSWORD="<mot de passe d'application>"`, `MAIL_FROM="Locali <no-reply@locali.re>"`,
   `MAIL_REPLY_TO="contact@locali.re"`.
4. DNS de `locali.re` : SPF `v=spf1 include:_spf.google.com ~all`, DKIM généré dans la console
   d'administration Google (Applications → Gmail → Authentifier les e-mails), DMARC
   `v=DMARC1; p=none; rua=mailto:contact@locali.re`.
5. `dc run --rm tools npm run email:test -- <votre adresse>`.

Limite : environ 2 000 e-mails par jour et par compte. Au-delà (newsletter large), passer à un
service transactionnel.

**Choisir le fournisseur** : préférer un service hébergé dans l'Union européenne (Brevo,
Scaleway Transactional Email, Mailjet…) et signer son contrat de traitement des données
(DPA), comme prévu dans `docs/legal.md`. Le citer dans la politique de confidentialité
(section Destinataires, encore « à compléter »).

**Domaine d'envoi** : pour ne pas finir en spam, déclarer chez l'hébergeur DNS du domaine
les enregistrements donnés par le fournisseur : **SPF**, **DKIM** et **DMARC**. Utiliser une
adresse `MAIL_FROM` de ce domaine.

## Dans le code

- `src/server/email.ts` : `sendEmail({ to, subject, text, html })`.
- `src/server/email-templates.ts` : un modèle par e-mail. Les textes sont dans
  `messages/<langue>.json` (namespace `Email`), traduits dans la langue du destinataire
  (`User.locale`), pas celle de la page.
- **Textes modifiables par l'agence** (`/admin/emails`, droit Documents juridiques) : une ligne
  `EmailText` remplace une clé de `Email` pour une langue ; la supprimer remet le texte d'origine.
  Les modèles lisent toujours `emailMessages(locale)` (`src/server/email-texts.ts`), jamais les
  fichiers JSON directement. Les textes modifiés sont gardés en mémoire : chargés au démarrage
  (`src/instrumentation.ts`), rechargés après chaque modification et au plus tard une minute après
  une modification faite par une autre instance du serveur.
- Un texte modifié ne peut utiliser que les valeurs que l'e-mail fournit (`allowedEmailValues`) ; il
  est vérifié par le traducteur avant d'être enregistré. L'aperçu (`buildEmailPreview`) passe par les
  mêmes modèles que les vrais envois, avec des données fictives.
- Toujours une version texte en plus du HTML. Jamais de permis de conduire ni d'autre donnée
  sensible dans un e-mail (`docs/legal.md`).

## E-mails envoyés

| E-mail                       | Quand                                                       | Où dans le code                         |
| ---------------------------- | ----------------------------------------------------------- | --------------------------------------- |
| Confirmation de l'adresse    | Inscription, ou « Renvoyer » dans Mon profil                | `src/lib/auth.ts` (`emailVerification`) |
| Lien « Mot de passe oublié » | Page `/forgot-password` (lien valable 1 h)                  | `src/lib/auth.ts` (`sendResetPassword`) |
| Mot de passe modifié         | Après la réinitialisation ; déconnecte les autres appareils | `src/lib/auth.ts` (`onPasswordReset`)   |
| Compte supprimé              | Suppression du compte par le client                         | `account/profile/actions.ts`            |
| Rappel de caution            | Veille du départ (et J-5 avec Stripe), tâche planifiée      | `src/server/deposits.ts`                |
| Réservation caduque          | Sans caution 24 h après le départ prévu                     | `src/server/bookings.ts`                |

Ils partent après la réponse (`sendEmailAfterResponse`, via `after()` de Next) : la page
n'attend pas le serveur SMTP et le temps de réponse ne révèle pas si une adresse a un compte.
La demande de mot de passe oublié affiche le même message que l'adresse existe ou non.

La confirmation de l'adresse n'est pas exigée pour se connecter. Elle reste nécessaire pour
qu'une connexion Google rejoigne un compte e-mail existant.

À venir : confirmation de réservation (quand le paiement sera branché).

## Adresse de test personnelle

`EMAIL_TEST_TO` dans `.env` (jamais commité) : `npm run email:test` y envoie par défaut, et
`npm run db:seed` crée un compte client avec cette adresse (mot de passe `password123`,
adresse non confirmée) pour essayer tous les e-mails ci-dessus.

Avec Mailpit, ces e-mails arrivent dans Mailpit, pas dans la vraie boîte. Pour les recevoir
réellement, renseigner un vrai fournisseur SMTP dans `.env`.
