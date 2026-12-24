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
- **Journal des envois** (D60) : chaque tentative de `sendEmail` écrit une ligne `EmailLog` (modèle,
  destinataire, état `SENT` / `FAILED` / `SKIPPED`, Message-ID), jamais le contenu. Passer `bookingId`
  et `userId` à côté du modèle quand on les a : `sendEmailAfterResponse({ ...modele(...), bookingId })`.
  Lecture : `/admin/audit/emails` (droit Audit) et la fiche réservation. Gardé 1 an.
- **Pièces jointes PDF** (D61) : `attachments`, une fonction (`src/server/document-emails.ts`) appelée par
  `sendEmail` juste avant l'envoi, donc dans `after()` : la page n'attend jamais un PDF, et rien n'est fabriqué
  pour une adresse `.invalid` ou sans SMTP. Échec ou plus de 8 Mo (`MAX_ATTACHMENT_BYTES`) : l'e-mail part sans
  pièce jointe (le lien reste) et le serveur trace `[email attachment failed] template=…`, sans adresse. Le journal
  ne garde rien des pièces jointes. Le contrat joint n'a ni permis, ni pièce d'identité, ni date de naissance.

## E-mails envoyés

Liste des modèles : `EMAIL_GROUPS` (`src/lib/email-texts.ts`, page `/admin/emails`), plus les alertes internes.
Depuis D32, ne partent plus : annulation, permis refusé, réponse à une demande de remise, réservation caduque (sauf la réservation de nuit non validée, D62).

| E-mail                                                      | Quand                                                                            | Où dans le code                                                | Pièce jointe PDF (D61)                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| Confirmation de l'adresse                                   | Inscription, « Renvoyer » dans Mon profil ; nouvelle adresse après un changement | `src/lib/auth.ts` (`emailVerification`)                        | —                                                                  |
| Choisir son mot de passe                                    | Compte créé par l'agence, ou par une réservation sans compte (avec sa référence) | `src/lib/auth.ts`                                              | —                                                                  |
| Confirmer la réservation (lien)                             | Réservation sans compte d'une adresse qui a déjà un compte (D37)                 | `src/server/guest-booking.ts`                                  | —                                                                  |
| Lien « Mot de passe oublié »                                | Page `/forgot-password` (lien valable 1 h)                                       | `src/lib/auth.ts` (`sendResetPassword`)                        | —                                                                  |
| Mot de passe modifié                                        | Après la réinitialisation ; déconnecte les autres appareils                      | `src/lib/auth.ts` (`onPasswordReset`)                          | —                                                                  |
| Changement d'adresse à approuver                            | Envoyé à l'ancienne adresse                                                      | `src/lib/auth.ts`                                              | —                                                                  |
| Code de connexion                                           | Double authentification par e-mail                                               | `src/lib/auth.ts`                                              | —                                                                  |
| Réservation reçue (confirmation, L221-13)                   | Après une commande en ligne ou prise par l'agence                                | `book/[vehicleId]/actions.ts`, `admin/bookings/new/actions.ts` | CGL du contrat                                                     |
| Réservation de nuit validée                                 | L'agence valide un départ ou un retour de nuit (D62)                             | `admin/bookings/[id]/actions.ts`                               | —                                                                  |
| Réservation indisponible (nuit)                             | Refus de l'agence, ou pas de validation à l'heure de départ (D62)                | `src/server/bookings.ts` (`cancelBooking`)                     | —                                                                  |
| Contrat à signer                                            | L'agence signe et envoie le lien au client                                       | `src/server/booking-documents.ts`                              | Contrat (sans permis ni pièce d'identité)                          |
| Contrat signé                                               | La seconde signature complète le contrat (client ou agence)                      | `src/server/booking-documents.ts` (`sendSignedContract`)       | Contrat signé, avec ses avenants (sans permis ni pièce d'identité) |
| Rappel de la veille                                         | Veille du départ (permis original, carte), tâche planifiée, Stripe ou non        | `src/server/deposits.ts` (`sendDepositReminders`)              | —                                                                  |
| Facture                                                     | Envoi de la facture depuis la réservation, facture corrigée (D36)                | `src/server/booking-documents.ts`                              | Facture, et l'avoir après une correction                           |
| Facture au partenaire SAV                                   | Réception du véhicule de courtoisie (D34, D40)                                   | `src/server/booking-documents.ts`                              | Facture                                                            |
| Nouvelle offre (newsletter)                                 | Un admin annonce une remise, abonnés confirmés seulement                         | `src/server/newsletter.ts` (`announceDiscount`)                | —                                                                  |
| Suppression programmée                                      | Le développeur programme la suppression d'un compte vérifié (48 h)               | `src/server/account-deletion.ts`                               | —                                                                  |
| Compte supprimé par l'agence                                | Après la suppression programmée ou immédiate                                     | `src/server/account-deletion.ts`                               | —                                                                  |
| Compte supprimé                                             | Suppression du compte par le client                                              | `account/profile/actions.ts`                                   | —                                                                  |
| Caution confirmée                                           | Empreinte en ligne réussie (Stripe, inactif depuis D32)                          | `src/server/deposits.ts`                                       | —                                                                  |
| Alerte à l'équipe (nouvelle réservation, contrat non signé) | Réservation en ligne ; contrat non signé 2 h après (D39)                         | `src/server/staff-alerts.ts`                                   | —                                                                  |
| Signalement d'un problème / corrigé                         | Entre l'équipe et le développeur                                                 | `admin/support/actions.ts`, `developer/actions.ts`             | —                                                                  |

Les textes « prolongation acceptée / refusée » existent (`/admin/emails`) mais ne sont envoyés nulle part
aujourd'hui.

**Valeurs obligatoires** : un texte modifié dans `/admin/emails` ne peut pas retirer le lien de désabonnement
de la newsletter, le code de connexion, le loueur, le médiateur, ni les conditions d'annulation de la
confirmation de commande (`REQUIRED_EMAIL_VALUES`).

**Pied de page** : avec `MAIL_REPLY_TO`, il invite à répondre (`Email.footerReply`) ; sans, il demande de ne pas
répondre (`Email.footer`).

**Tâche planifiée** (`/api/cron/bookings`, toutes les 15 min) : une seule exécution à la fois (verrou
consultatif Postgres, `src/server/cron-lock.ts`) ; chaque étape est isolée, une erreur n'arrête pas les
suivantes. Les rappels et suppressions sont réservés ligne par ligne avant l'envoi : jamais deux fois le
même e-mail.

Ils partent après la réponse (`sendEmailAfterResponse`, via `after()` de Next) : la page
n'attend pas le serveur SMTP et le temps de réponse ne révèle pas si une adresse a un compte.
La demande de mot de passe oublié affiche le même message que l'adresse existe ou non.

La confirmation de l'adresse n'est pas exigée pour se connecter. Elle reste nécessaire pour
qu'une connexion Google rejoigne un compte e-mail existant, et pour réserver en ligne avec un compte (D23).

## Adresse de test personnelle

`EMAIL_TEST_TO` dans `.env` (jamais commité) : `npm run email:test` y envoie par défaut, et
`npm run db:seed` crée un compte client avec cette adresse (mot de passe `password123`,
adresse non confirmée) pour essayer tous les e-mails ci-dessus.

Avec Mailpit, ces e-mails arrivent dans Mailpit, pas dans la vraie boîte. Pour les recevoir
réellement, renseigner un vrai fournisseur SMTP dans `.env`.
