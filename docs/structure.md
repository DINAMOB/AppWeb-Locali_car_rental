# Locali — Structure du projet

Oct 8, 2026 · @VIMANAS

Chaque fichier du dépôt appartient à une des sept catégories ci-dessous. Pour chacun : son rôle et quand le modifier.

## Vue d'ensemble

```text
┌──────────────────────────── 4. Qualité et conventions ────────────────────────────┐
│          ESLint, Prettier, TypeScript, Node 22 — vérifié par npm run check          │
└────────────────────────────────────────────────────────────────────────────────────┘
 ┌─────────────────┐       ┌─────────────────┐       ┌──────────────────────────┐
 │ 3. Environnement│──────▶│ 1. Application  │──────▶│ 2. Base de données       │
 │ setup, compose, │       │ src/app, src/lib│       │ schema.prisma, migrations│
 │ Dockerfile      │       │ next.config.ts  │       │ seed.ts                  │
 └─────────────────┘       └────────▲────────┘       └────────────┬─────────────┘
                                    │ client importé              │ prisma generate
                                    │                ┌────────────▼─────────────┐
                                    └────────────────│ 7. Fichiers générés      │
                                                     │ src/generated, .next     │
                                                     └──────────────────────────┘
┌──────────────────── 5. Dépendances et 6. Scripts npm (package.json) ───────────────┐
└────────────────────────────────────────────────────────────────────────────────────┘
```

Version en ligne, avec le schéma interactif :
https://claude.ai/code/artifact/9a5ff6e1-5892-442e-9f02-787ab4a3803b

L'environnement fait tourner l'application, qui lit la base via le client Prisma généré. Les conventions encadrent le tout, et `package.json` porte les dépendances et les scripts.

## 1. Application

Le code de l'application Next.js 16 vit dans `src/`. C'est là que se fera l'essentiel du développement.

| Élément                                                                                                                                                                                | Rôle                                                                                                                                                                                                                                                            | Quand le modifier                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/app/`                                                                                                                                                                             | Pages et routes (App Router) : `layout.tsx`, `page.tsx`, `globals.css`                                                                                                                                                                                          | À chaque nouvelle page ou route API                                                                           |
| `src/lib/prisma.ts`                                                                                                                                                                    | Client Prisma unique, réservé au serveur (`server-only`)                                                                                                                                                                                                        | Rarement : options du client ou du pool                                                                       |
| `src/lib/env.ts`                                                                                                                                                                       | Lit et valide les variables d'environnement avec Zod ; l'app refuse de démarrer si l'une manque                                                                                                                                                                 | À chaque nouvelle variable (Stripe, S3…)                                                                      |
| `next.config.ts`                                                                                                                                                                       | Config Next : `output: "standalone"` pour Docker, `cacheComponents`, Tailwind via Turbopack                                                                                                                                                                     | Nouvelle option framework, domaines d'images                                                                  |
| `src/server/fleet-care.ts`, `src/server/storage.ts`                                                                                                                                    | Dossier véhicule : états des lieux, dégâts, réparations et leurs photos (bucket S3 privé, voir `docs/storage.md`)                                                                                                                                               | Nouvelle information de suivi des véhicules                                                                   |
| `src/lib/damage-plan.ts`, `src/components/fleet-care/damage-plan.tsx`                                                                                                                  | Plan des dégâts : voiture vue du dessus, flancs dépliés ; chaque dégât garde sa partie (`Damage.part`) et le point touché (`markX`, `markY`, unités du plan)                                                                                                    | Nouvelle partie du véhicule (enum `CarPart` + forme + traductions `FleetCare.parts`)                          |
| `src/lib/admin-tours.ts`, `src/components/admin/tour-guide.tsx`, `start-tour-button.tsx`, `/admin/tutorial`                                                                            | Visites guidées du back-office : étapes (page, élément visé, droit), bulle sur le vrai écran, visite en cours dans `sessionStorage`                                                                                                                             | Nouvelle étape, ou écran déplacé : mettre à jour `TOURS` et ses textes `Tutorial`                             |
| `src/lib/service-partner.ts`, `src/server/service-partner.ts`, `src/lib/document-token.ts`, `/admin/partner`, `/sign/[id]`, `/documents/invoice/[id]`                                  | SAV Citroën (D34) : partenaire, réservation de courtoisie facturée au partenaire, liens signés vers le contrat et la facture                                                                                                                                    | Nouveau lien sans compte : un nouvel usage dans `DocumentPurpose`, jamais réutiliser un jeton                 |
| `src/lib/agency-rate.ts`, `src/components/admin/auto-submit-form.tsx`, `src/components/admin/daily-rate-form.tsx`                                                                      | Prix par jour convenu à l'agence (motif obligatoire, sans remise en plus), formulaire de recherche envoyé seul, tarif modifié depuis la fiche véhicule (D31)                                                                                                    | Un prix convenu passe toujours par `createBooking` (`negotiatedRate`)                                         |
| `src/lib/rental-places.ts`, `src/components/rental-places.tsx`, `getRentalPlaces`                                                                                                      | Lieux de départ et de retour sous les dates (agence, ou ceux du dernier avenant qui en fixe un)                                                                                                                                                                 | Nouveau lieu possible (livraison…) : un avenant, jamais un champ à part                                       |
| `src/server/google-calendar.ts`, `src/lib/google-calendar-sync.ts`                                                                                                                     | Agenda de la flotte écrit dans Google Agenda par l'API (compte de service), 10 s après un changement (`live_version`)                                                                                                                                           | Même texte que le flux `/api/calendar` : jamais de nom ni de téléphone                                        |
| `src/server/email-texts.ts`, `src/lib/email-texts.ts`, `src/server/email-previews.ts`, `src/instrumentation.ts`, `/admin/emails`                                                       | Textes des e-mails modifiables par l'agence (table `EmailText`), aperçu avec données fictives, chargement des textes au démarrage                                                                                                                               | Nouvel e-mail : l'ajouter à `EMAIL_GROUPS` et à `buildEmailPreview`                                           |
| `src/app/[locale]/admin/*/actions.ts`, `src/components/admin/`                                                                                                                         | Back-office : création et modification des véhicules, confirmation et annulation des réservations, vérification des permis (date et auteur enregistrés), rôles. Règles pures dans `src/lib/vehicle-form.ts`, `src/lib/booking-status.ts`, `src/server/roles.ts` | Nouvelle action admin : vérifier `requireAdmin()` dans l'action elle-même                                     |
| `src/app/[locale]/admin/bookings/[id]/_file/`, `admin/bookings/new/_steps/`                                                                                                            | Fiche réservation et réservation par l'agence découpées en blocs (dossiers `_` : hors routage). `_file/state.ts` calcule une fois où en est la réservation, chaque bloc rend sa partie                                                                          | Nouveau bloc : un fichier de plus, la page ne fait que lire et assembler                                      |
| `src/components/admin/agenda.tsx`, `fleet-watch.tsx`, `agenda-parts.tsx`                                                                                                               | Tableau de bord : agenda du jour et priorités, onglet Flotte et entretien, pièces communes (actions de ligne, plaque, icônes)                                                                                                                                   | Nouveau bloc du tableau de bord : un composant dans le fichier de son onglet                                  |
| `src/components/booking-flow.tsx`, `guest-fields.tsx`, `src/lib/kept-details.ts`                                                                                                       | Réservation en étapes au téléphone, une page sur PC ; coordonnées gardées en mémoire (jamais dans le navigateur) quand on change de voiture ou d'option                                                                                                         | —                                                                                                             |
| `src/components/fleet-search.tsx`, `sheet.tsx`, `phone-bar.tsx`                                                                                                                        | Liste des voitures et ses filtres, feuille du téléphone, barre encre du haut de l'écran                                                                                                                                                                         | —                                                                                                             |
| `src/components/fleet-care/inspection-flow.tsx`, `admin/bookings/[id]/inspection/[kind]/`                                                                                              | Saisie d'un état des lieux (relevés, photos par vue, dégâts sur le plan), enregistrés ensemble par `recordInspection`                                                                                                                                           | —                                                                                                             |
| `src/components/season-decor.tsx`, `season-scene.tsx`, `src/lib/season-engine.ts`, `public/brand/season/`                                                                              | Thèmes de saison des pages client (D69) : guirlande, chapeau, objet à toucher, neige qui s'accumule                                                                                                                                                             | Nouveau thème : ses trois dessins, ses couleurs `--season-*`, sa ligne dans `SEASONS`                         |
| `src/components/admin/late-return.tsx`, `today-board.tsx`, `fleet-strip.tsx`, `src/lib/late.ts`                                                                                        | Retours en retard, départs et retours du jour, chiffres de la flotte (tableau de bord et planning)                                                                                                                                                              | —                                                                                                             |
| `src/app/[locale]/admin/planning/_parts/`                                                                                                                                              | Planning : grille par voiture, vue par jour du téléphone, barres par état                                                                                                                                                                                       | —                                                                                                             |
| `src/lib/discount-draft.ts`, `src/components/admin/discount-form*.tsx`                                                                                                                 | Formulaire guidé des remises : réponses et champs envoyés (pur, testé), questions affichées                                                                                                                                                                     | Nouvelle question : un champ dans `Draft` et dans `discountFormFields`                                        |
| `vitest.config.mts`, `src/test/`, `*.db.test.ts`                                                                                                                                       | Tests sur une vraie base (`npm run test:db`) : base `locali_test` créée et migrée seule, vidée avant chaque test                                                                                                                                                | Nouvelle règle tranchée par la base : un test `*.db.test.ts`                                                  |
| `src/app/[locale]/(public)/book/`, `src/server/bookings.ts`, `src/lib/driver.ts`                                                                                                       | Réservation en ligne : récapitulatif précontractuel, éligibilité du conducteur (`/account/documents`), création `PENDING` (la base refuse les chevauchements, erreur `23P01` reconnue par `src/lib/booking-errors.ts`), e-mail de confirmation                  | Paiement de la location en ligne : fixer `expiresAt` dans `createBooking`                                     |
| `src/lib/booking-draft.ts`, `src/server/booking-drafts.ts`, `admin/bookings/new/_steps/drafts.tsx`                                                                                     | Brouillons de réservation de l'agence (D55) : étapes gardées, un par client, repris ou supprimés, purgés après 30 jours                                                                                                                                         | Nouveau paramètre des étapes : l'ajouter à `KEPT`                                                             |
| `src/server/contracts.ts`, `src/server/invoices.ts`, `src/lib/contract.ts`, `src/lib/invoice.ts`                                                                                       | Contrat figé à la commande et factures/avoirs émis à la confirmation, en JSON versionné (`schema: 1`) rendu par des pages imprimables. Numéros de facture tirés de `InvoiceCounter` dans la même transaction                                                    | Changer le contenu : nouvelle version de `schema`, sans modifier les documents déjà émis                      |
| `src/lib/rental-quote.ts`, `src/lib/discount.ts`, `src/server/discounts.ts`, `/admin/discounts`                                                                                        | Prix d'une location et remises : règle pure, la même dans le navigateur (simulation), sur le récapitulatif et dans `createBooking`. Disponibilité en direct : `/api/vehicles/[id]/availability`                                                                 | Nouvelle règle de prix : dans `quoteRental`, puis contrat et facture (nouvelle version de `schema`)           |
| `src/server/legal-documents.ts`, `src/lib/terms.ts`, `src/lib/legal-info.ts`, `/admin/legal`                                                                                           | Mentions légales (`LegalSettings`, une ligne) et versions publiées des CGL (`TermsVersion`), modifiables par le droit Juridique ; avant la première publication, valeurs de `legal-info.ts` et `messages/*.json` (Terms)                                        | Nouveau document juridique modifiable                                                                         |
| `src/server/pdf/`, `src/server/document-templates.ts`, `src/server/document-emails.ts`, `src/lib/document-template.ts`, `src/lib/pdf-mask.ts`, `public/fonts/pdf/`, `/admin/documents` | Documents PDF (D61) : contrat, facture et CGL générés côté serveur (`@react-pdf/renderer`), joints aux e-mails ; modèle versionné (`DocumentTemplate`) ; contrat envoyé par e-mail sans permis ni pièce d'identité ; polices sous licence OFL                   | Nouveau document PDF ou nouveau champ du modèle                                                               |
| `src/server/driver-lookup.ts`, `/admin/drivers`                                                                                                                                        | Recherche du conducteur à une date donnée pour la désignation ANTAI                                                                                                                                                                                             | —                                                                                                             |
| `public/`                                                                                                                                                                              | Fichiers statiques servis tels quels : `brand/` (logo), `vehicles/` (photos des véhicules)                                                                                                                                                                      | Photo de véhicule : la déposer dans `public/vehicles/` et renseigner `Vehicle.imageUrl` (`/vehicles/nom.jpg`) |

## 1 bis. Modules de `src/server` et `src/lib`

La logique métier vit dans `src/server/` (accès base, `server-only`, indépendante de Next) et les règles pures,
testées sans base, dans `src/lib/`. Un fichier par ligne ; les tests (`*.test.ts`, `*.db.test.ts`) sont à côté du
module qu'ils couvrent. Nouveau module : l'ajouter ici.

### `src/server/`

| Fichier                    | Rôle                                                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `account-deletion.ts`      | Suppression d'un compte client par le développeur : tout de suite, ou 48 h après l'e-mail de prévenance (`deleteUserAccount`) |
| `admin-nav.ts`             | Menu du back-office : entrées, icônes et droit requis pour chacune                                                            |
| `agency-clients.ts`        | Clients traités directement par l'agence (comptoir, téléphone) : recherche et création de compte                              |
| `agenda.ts`                | À-faire du tableau de bord, entretien à prévoir et événements de l'agenda de la flotte                                        |
| `appointments.ts`          | Rendez-vous véhicule (contrôle technique, garage…), verrou `lockVehicle`, `operationalVehicle`                                |
| `audit.ts`                 | Journal d'audit (qui a fait ou consulté quoi), en ajout seul                                                                  |
| `auth.ts`                  | Session et gardes : `requireUser`, `requireAdmin(domaine)`, `requireOwner`, `requireDeveloper`                                |
| `booking-changes.ts`       | Changements après coup (D36, D46, D50) : nouvelles dates, changement de véhicule, facture corrigée                            |
| `return-charges.ts`        | Frais de retour (D59) : barème du propriétaire, frais retenus par l'agence, facture corrigée                                  |
| `booking-confirmation.ts`  | Confirmation par lien d'une réservation sans compte (`/book/confirm/[id]`)                                                    |
| `booking-documents.ts`     | Envois après le travail de l'agence : signature du contrat, lien de signature, contrat signé, factures, renvoi (D61)          |
| `document-emails.ts`       | Pièces jointes PDF des e-mails (D61), fabriquées au moment de l'envoi                                                         |
| `document-templates.ts`    | Versions du modèle des documents PDF (D61) : version en vigueur à une date, publication                                       |
| `pdf/`                     | PDF du contrat, de la facture et des CGL (D61) : mise en page, polices, chargement depuis la base, réponse HTTP               |
| `booking-drafts.ts`        | Brouillons des réservations de l'agence (D55), un par client                                                                  |
| `bookings.ts`              | `createBooking`, annulation, paiement au comptoir (`recordCounterPayment`), expiration (`expireStaleBookings`)                |
| `calendar-access.ts`       | Accès de l'équipe à l'agenda Google (D43) : demandes, partage et retrait par le propriétaire                                  |
| `cancellation-requests.ts` | Demandes d'annulation des clients (CGL art. 11), enregistrées par `cancelBooking`                                             |
| `contracts.ts`             | Contrats figés à la commande, avenants, signatures (empreinte du document)                                                    |
| `cron-lock.ts`             | Tâches planifiées (`/api/cron/*`) : une exécution à la fois (verrou consultatif Postgres)                                     |
| `dashboard.ts`             | Chiffres de location du tableau de bord                                                                                       |
| `data-export.ts`           | Export RGPD du client : lectures en `select` explicites                                                                       |
| `delivery.ts`              | Livraison (D38) : distance depuis l'agence (IGN) et réglages des frais                                                        |
| `deposits.ts`              | Caution : empreinte Stripe, événements du webhook, caution au comptoir                                                        |
| `discount-requests.ts`     | Offres parues après la commande : ce que le client peut demander, décisions de l'agence                                       |
| `discounts.ts`             | Remises : `listActiveDiscounts` (seule lecture autorisée), création et modification                                           |
| `driver-lookup.ts`         | Conducteur d'un véhicule à une date (désignation ANTAI)                                                                       |
| `email-log.ts`             | Journal des e-mails envoyés (D60) : liste de `/admin/audit/emails`, e-mails d'une réservation                                 |
| `email-previews.ts`        | Aperçu des e-mails avec des données fictives (`/admin/emails`)                                                                |
| `email-templates.ts`       | Contenu de chaque e-mail, traduit dans la langue du destinataire                                                              |
| `email-texts.ts`           | Textes d'e-mails modifiés par l'agence (table `EmailText`), chargés au démarrage                                              |
| `email.ts`                 | Envoi SMTP (`sendEmail`, rien vers `.invalid`, chaque tentative journalisée, D60), envoi après la réponse                     |
| `extensions.ts`            | Prolongations : demande du client, prolongation par l'agence, décision, paiement du supplément                                |
| `fleet-care.ts`            | Dossier véhicule : états des lieux (`recordInspection`), dégâts, réparations                                                  |
| `inspection-signatures.ts` | Signature du client sur les états des lieux (D68)                                                                             |
| `google-calendar.ts`       | Écriture de l'agenda de la flotte dans Google Agenda (compte de service) et ACL                                               |
| `guest-booking.ts`         | Réservation sans compte (D37), en attente jusqu'au lien de confirmation                                                       |
| `invoices.ts`              | Factures et avoirs : émission, avoir + nouvelle facture (`reissueInvoice`), facture du partenaire                             |
| `legal-documents.ts`       | Mentions légales et versions publiées des CGL                                                                                 |
| `newsletter.ts`            | Lettre des offres : inscription par le client, envoi par `announceDiscount`, désabonnement                                    |
| `password-reset.ts`        | Réinitialisation du mot de passe : le compte a-t-il déjà un mot de passe                                                      |
| `planning.ts`              | Planning du back-office : réservations, rendez-vous et dégâts majeurs par véhicule                                            |
| `problem-reports.ts`       | Signalements de l'équipe au développeur (`/admin/support`, `/developer`)                                                      |
| `rate-limit.ts`            | Limite de tentatives par adresse IP, en mémoire, pour les Server Actions                                                      |
| `ratings.ts`               | Notes laissées par les clients après une location, et leurs moyennes                                                          |
| `rental-options.ts`        | Options et forfaits proposés avec un véhicule (D47, D54), prix relus en base                                                  |
| `retention.ts`             | Purge planifiée des données personnelles arrivées au bout de leur durée de conservation                                       |
| `roles.ts`                 | Rôles et droits (`effectivePermissions`, `can`), pur                                                                          |
| `sav.ts`                   | Onglet SAV (D34, D40) : véhicules de courtoisie, bon de commande, `confirmPartnerOrder`                                       |
| `scans.ts`                 | Documents numérisés (`saveScan`) : papiers du véhicule, bon de commande, permis et pièce d'identité                           |
| `service-partner.ts`       | Lecture et enregistrement du partenaire SAV                                                                                   |
| `site-settings.ts`         | Mode maintenance et signature de l'agence                                                                                     |
| `staff-accounts.ts`        | Ce que seul le développeur fait au compte d'un autre (nom, adresse, mot de passe, 2FA, sessions)                              |
| `staff-alerts.ts`          | Alertes à l'équipe (D39) par e-mail et Web Push, rappels de signature                                                         |
| `staff-roles.ts`           | Rôles d'équipe (`StaffRole`) créés par le propriétaire                                                                        |
| `storage.ts`               | Stockage des fichiers : bucket S3 privé ou dossier `STORAGE_DIR`                                                              |
| `stripe.ts`                | Client Stripe, nul tant que la clé n'est pas renseignée                                                                       |
| `test-data.ts`             | Données de test (D48) : marquage et purge complète par le développeur                                                         |
| `users.ts`                 | Listes des clients et de l'équipe, recherche par téléphone                                                                    |
| `vehicle-photos.ts`        | Photos publiques de la flotte, sous leur propre préfixe du bucket                                                             |
| `vehicle-removal.ts`       | Retrait d'un véhicule : supprimé s'il n'a jamais roulé, archivé sinon                                                         |
| `vehicles.ts`              | Recherche de disponibilité (`listAvailableVehicles`), même règle que `Booking_no_overlap`                                     |
| `vpn.ts`                   | Requêtes venues du VPN du développeur (en-tête ajouté par Caddy)                                                              |

### `src/lib/`

| Fichier                    | Rôle                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `address-search.ts`        | Suggestions d'adresse pendant la saisie (base adresse nationale, IGN), sans jamais bloquer               |
| `admin-action.ts`          | Résultat des actions du back-office et motifs de refus ou d'annulation                                   |
| `admin-filters.ts`         | Filtres des listes du back-office, lus dans l'URL                                                        |
| `admin-tours.ts`           | Visites guidées du back-office (D30) : étapes et repères                                                 |
| `admin-vehicle-filter.ts`  | Recherche dans la liste des véhicules du back-office                                                     |
| `agency-rate.ts`           | Prix par jour convenu au comptoir (D31), motif obligatoire                                               |
| `agency.ts`                | Adresse de l'agence où l'on prend et rend les voitures, carte et itinéraires                             |
| `agenda.ts`                | À-faire du tableau de bord, construit à partir des réservations et rendez-vous                           |
| `appointments.ts`          | Règles des rendez-vous véhicule et calendrier du mois d'un véhicule                                      |
| `audit.ts`                 | Clés d'action du journal d'audit, différences de champs, filtres de `/admin/audit`                       |
| `document-template.ts`     | Modèle des documents PDF (D61) : schéma, version en vigueur, format des clauses, formulaire              |
| `pdf-mask.ts`              | Contrat envoyé par e-mail (D61) : permis, pièce d'identité et date de naissance retirés                  |
| `email-log.ts`             | Ligne du journal des e-mails (D60) : champs gardés, jamais le contenu ; filtres de `/admin/audit/emails` |
| `auth-client.ts`           | Client Better Auth du navigateur, étape de double authentification                                       |
| `auth.ts`                  | Configuration de Better Auth (Google, code par e-mail, 2FA, passkeys)                                    |
| `booking-change.ts`        | Règles des changements après coup (D36, D50) : dates, prix par jour, retour anticipé                     |
| `booking-draft.ts`         | Brouillon d'une réservation de l'agence (D55) : paramètres gardés (`KEPT`)                               |
| `booking-errors.ts`        | Reconnaît les refus de la base à l'insertion d'une réservation (`23P01`…)                                |
| `booking-extras.ts`        | Vol d'arrivée et note libre ajoutés à une réservation (D37)                                              |
| `booking-lapse.ts`         | Réservations en attente caduques : délai avant expiration                                                |
| `booking-link.ts`          | Période de location transmise dans l'URL entre la fiche véhicule et la réservation                       |
| `booking-reference.ts`     | Référence client `LOC-XXXXXX`                                                                            |
| `booking-status.ts`        | Changements de statut d'une réservation faits par l'équipe                                               |
| `bot-check.ts`             | Filtre léger contre les robots des formulaires publics                                                   |
| `calendar-access.ts`       | Formulaire d'accès à l'agenda (D43)                                                                      |
| `calendar-lanes.ts`        | Calendrier du mois d'un véhicule : une barre par semaine et par réservation                              |
| `calendar-token.ts`        | Adresse secrète du flux d'agenda, dérivée de `CALENDAR_FEED_SECRET`                                      |
| `calendar.ts`              | Grilles du mois des sélecteurs de date                                                                   |
| `cancellation-request.ts`  | Demande d'annulation du client : délai et frais des CGL (art. 11)                                        |
| `client-email.ts`          | Client sans e-mail (D28) : adresse factice `.invalid`                                                    |
| `client-ip.ts`             | Adresse du client lue dans `X-Forwarded-For`, selon le nombre de proxys de confiance                     |
| `commune-search.ts`        | Suggestions de code postal et de commune (geo.api.gouv.fr)                                               |
| `console-nav.ts`           | Cookie du menu latéral replié du back-office                                                             |
| `contract-amendment.ts`    | Avenants au contrat : conducteur additionnel, lieux, dates, clause libre                                 |
| `contract.ts`              | Contenu figé du contrat de location (JSON versionné)                                                     |
| `countries.ts`             | Codes pays proposés par le champ pays                                                                    |
| `damage-plan.ts`           | Plan des dégâts : parties de la voiture et points touchés                                                |
| `dashboard.ts`             | Calcul des chiffres du tableau de bord                                                                   |
| `data-export.ts`           | Mise en forme de l'export RGPD du client                                                                 |
| `date-format.ts`           | Date et heure affichées partout (sans virgule)                                                           |
| `delivery-fee.ts`          | Frais de livraison et de reprise (D38), `quoteDelivery`                                                  |
| `deposit.ts`               | Caution d'une réservation : en ligne (Stripe) ou au comptoir                                             |
| `discount-draft.ts`        | Formulaire guidé des remises : réponses et champs envoyés                                                |
| `discount-request.ts`      | Offre parue après la commande : quand et à quel prix la demander                                         |
| `discount.ts`              | Remises : laquelle s'applique, formulaire, codes promo                                                   |
| `document-scan.ts`         | Règles des documents numérisés par type, redressement de la photo                                        |
| `document-token.ts`        | Liens sans compte vers un document (`contract-sign`, `partner-invoice`, `booking-confirm`)               |
| `driver-form.ts`           | Formulaire des informations du conducteur                                                                |
| `agency-steps.ts`          | Étapes d'une réservation par l'agence (D70)                                                              |
| `email-copies.ts`          | Adresses en copie d'une facture (D71)                                                                    |
| `id-scan.ts`               | Lecture d'une pièce d'identité et d'un permis à partir du texte de la photo (D70)                        |
| `photo-text.ts`            | Texte d'une photo, lu dans le navigateur (tesseract.js)                                                  |
| `driver.ts`                | Qui peut conduire : âge, ancienneté du permis, jeune conducteur (`driverLimits`)                         |
| `email-texts.ts`           | Textes d'e-mails modifiables par l'agence : groupes et clés                                              |
| `env.ts`                   | Variables d'environnement validées par Zod ; seule lecture de `process.env`                              |
| `extension.ts`             | Prolongation : quand elle est possible et ce qu'elle coûte                                               |
| `fleet-care.ts`            | Règles des états des lieux, dégâts et réparations                                                        |
| `form-errors.ts`           | Champ refusé par le serveur : cadre rouge et retour sur le champ (`useFieldError`)                       |
| `google-calendar-sync.ts`  | Ce qu'il faut écrire ou effacer dans Google Agenda                                                       |
| `google-provider.ts`       | Options de la connexion Google : redirection seule, jamais de connexion par `idToken` (2FA)              |
| `home-view.ts`             | Paramètre `?view=site` : l'accueil du site pour l'équipe                                                 |
| `ical.ts`                  | Texte iCalendar du flux d'agenda                                                                         |
| `invoice.ts`               | Factures et avoirs : TVA, numérotation, contenu figé, export CSV                                         |
| `return-charges.ts`        | Frais de retour (D59) : proposition de retard et de carburant, formulaires                               |
| `landing.ts`               | Page d'arrivée après la connexion                                                                        |
| `legal-info.ts`            | Champs des mentions légales et valeurs par défaut                                                        |
| `maintenance.ts`           | Alertes de contrôle technique et de révision                                                             |
| `money.ts`                 | Montants en centimes, affichés par `formatCents`                                                         |
| `online-booking-limits.ts` | Limites d'une commande en ligne : départ au plus tôt, durée maximale, horizon (`RENTAL_POLICY`)          |
| `online-draft.ts`          | Brouillon d'une réservation en ligne (D56), dans le navigateur seulement                                 |
| `open-end.ts`              | Location SAV sans date de fin (D42) : `endsAfter`, `endedBefore`, `holdsAfter`                           |
| `paper-booking.ts`         | Location sur contrat papier (D28) : règles de départ passé                                               |
| `payment.ts`               | Paiement au comptoir : moyens de paiement                                                                |
| `person-name.ts`           | Nom d'une personne seulement (jamais de lien) dans les e-mails                                           |
| `phone-search.ts`          | Chiffres recherchés dans les téléphones enregistrés                                                      |
| `planning.ts`              | Grille du planning : un véhicule par ligne, un jour de l'agence par colonne                              |
| `prisma.ts`                | Client Prisma unique, réservé au serveur                                                                 |
| `problem-report.ts`        | Formulaire des signalements de l'équipe au développeur                                                   |
| `rating.ts`                | Notes : règles communes au serveur et aux pages                                                          |
| `rental-options.ts`        | Options et forfaits (D47, D54) : `optionTotalCents`, `optionsDailyCents`                                 |
| `rental-places.ts`         | Lieux de départ et de retour (agence ou dernier avenant)                                                 |
| `rental-policy.ts`         | Règles commerciales des CGL (`RENTAL_POLICY`) : délais, frais, âge                                       |
| `rental-quote.ts`          | Prix d'une location (`quoteRental`), seul calcul                                                         |
| `rental-search.ts`         | Recherche de location : catégories, dates à l'heure de l'agence (`agencyDateTime`), jours (`rentalDays`) |
| `retention.ts`             | Durées de conservation des données personnelles                                                          |
| `safe-redirect.ts`         | `safeRedirectPath` : redirection vers le site seulement                                                  |
| `service-partner.ts`       | Partenaire SAV (D34) : formulaire et tarif                                                               |
| `signature-drawing.ts`     | Signature dessinée, gardée en chemin SVG                                                                 |
| `signer-name.ts`           | Nom du signataire lu dans un formulaire                                                                  |
| `site-maintenance.ts`      | Mode maintenance : pages ouvertes (`OPEN_DURING_MAINTENANCE`)                                            |
| `social-two-factor.ts`     | Double authentification après une connexion Google                                                       |
| `terms.ts`                 | CGL : version acceptée sur chaque réservation                                                            |
| `test-accounts.ts`         | Comptes du seed proposés en un clic, en développement seulement                                          |
| `test-data.ts`             | Règles de la purge des données de test (D48)                                                             |
| `theme.ts`                 | Thème clair, sombre ou système                                                                           |
| `unsubscribe-token.ts`     | Lien signé de désabonnement de la lettre des offres                                                      |
| `uploads.ts`               | Règles des fichiers envoyés (types, taille)                                                              |
| `use-location-search.ts`   | Paramètres de l'URL courante dans un composant client                                                    |
| `vehicle-form.ts`          | Formulaire de création et de modification d'un véhicule                                                  |
| `vehicle-pricing.ts`       | Prix par jour suggéré (`suggestDailyRate`), simple indication                                            |
| `vehicle-state.ts`         | État d'un véhicule (D49) : badges du back-office                                                         |
| `vpn-sign-in.ts`           | Connexion sans mot de passe du développeur à travers le VPN                                              |

## 2. Base de données

Le schéma Prisma décrit les tables ; les migrations SQL sont la source de vérité appliquée à la base. Toute modification passe par `npm run db:migrate`.

| Élément                 | Rôle                                                                                                                       | Quand le modifier                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`  | Modèles `Vehicle`, `Customer`, `Booking` et enums. Montants en centimes, dates en `timestamptz`                            | À chaque changement de données, suivi de `npm run db:migrate`                                       |
| `prisma/migrations/`    | Historique SQL, appliqué dans l'ordre. La migration `init` contient la contrainte anti-double-réservation écrite à la main | Jamais à la main une fois appliquée ; seule exception : ajout de SQL que Prisma ne sait pas générer |
| `prisma/seed.ts`        | Données de test : véhicules, 1 client, 1 réservation. Relançable sans doublons                                             | Quand un nouvel écran a besoin de données de démo                                                   |
| `prisma7.config.ts`     | Config de la CLI Prisma 7 : chemin du schéma, des migrations, commande de seed, URL de connexion (`DIRECT_URL`)            | Rarement                                                                                            |
| `src/generated/prisma/` | Client TypeScript généré par `prisma generate` (lancé automatiquement après `npm install`)                                 | Jamais : régénéré, ignoré par Git                                                                   |

**Règle métier en base :** une réservation `PENDING` ou `CONFIRMED` bloque le créneau du véhicule ; `CANCELLED` et `COMPLETED` le libèrent. Deux réservations bout à bout sont autorisées.

## 3. Environnement et conteneurs

Ces fichiers donnent à chaque développeur le même environnement, et à la production la même image, quel que soit l'hébergeur.

| Élément                                                                                              | Rôle                                                                                                                                                                                                                                                                             | Quand le modifier                             |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `scripts/setup.mjs`                                                                                  | Installation en une commande (`npm run setup`) : vérifie Node 22 et Docker, crée `.env`, installe, lance Postgres, migre, charge le seed                                                                                                                                         | Nouvelle étape d'installation (ex. bucket S3) |
| `docker-compose.yml`                                                                                 | Services locaux : `db` (Postgres 18), `mail` (Mailpit), `storage` (S3Mock) par défaut ; `app` via le profil `app`                                                                                                                                                                | Nouveau service local                         |
| `Dockerfile`                                                                                         | Image de production (dépendances, build, exécution) à partir de `node:22-alpine`, plus une étape `tools` (migrations, premier admin)                                                                                                                                             | Changement de version de Node, étape de build |
| `docker-compose.prod.yml`, `deploy/`                                                                 | Production sur un VPS : app, PostgreSQL, Caddy (`deploy/Caddyfile`), modèle de variables, sauvegarde chiffrée hors serveur (`backup.sh`, `restore-test.sh`), contrôle disque/certificat (`check-server.sh`), réglages des scripts (`env.ops.example`, D58, `docs/deploy-ovh.md`) | Nouveau service en production                 |
| `scripts/make-admin.ts`                                                                              | Nomme le premier admin en production (`npm run make-admin -- <e-mail>`), inscrit au journal d'audit                                                                                                                                                                              | —                                             |
| `scripts/make-owner.ts`                                                                              | Nomme le propriétaire (`npm run make-owner -- <e-mail>`) ; l'ancien redevient admin avec tous les droits. Journal d'audit                                                                                                                                                        | —                                             |
| `scripts/make-developer.ts`, `create-account.ts`                                                     | Nomme le développeur (`npm run make-developer`) ; crée un compte depuis la console, sans e-mail (`npm run create-account`)                                                                                                                                                       | —                                             |
| `scripts/delete-unavailable-periods.ts`                                                              | Liste les périodes « Indisponible » des calendriers (`npm run delete-unavailable`) ; ne les supprime qu'avec `-- --delete=<nombre listé>`. Journal d'audit                                                                                                                       | —                                             |
| `scripts/purge.ts`                                                                                   | Purge RGPD en ligne de commande (`npm run purge`, `purge:dry`), même code que `/api/cron/purge`                                                                                                                                                                                  | —                                             |
| `scripts/copy-ocr-assets.mjs`                                                                        | Copie tesseract.js et ses données dans `public/ocr` avant `dev` et `build` (scan du bon SAV)                                                                                                                                                                                     | Mise à jour de tesseract.js                   |
| `scripts/send-test-email.ts`, `allow-server-only.mjs`, `server-only-empty.cjs`, `generate-icons.mjs` | E-mail de test SMTP (`npm run email:test`), `server-only` neutralisé pour les scripts Node, icônes depuis `public/brand/app-icon.svg`                                                                                                                                            | —                                             |
| `.dockerignore`                                                                                      | Exclut `node_modules`, `.next`, `.env*`, le client généré, `docs` et les fichiers de la racine étrangers à l'app (PDF, documents de l'entreprise) de l'image                                                                                                                     | Nouveau dossier lourd ou secret               |
| `.devcontainer/`                                                                                     | Environnement complet dans Docker pour VS Code : Node 22, Postgres, Mailpit, S3Mock, extensions, seed au démarrage                                                                                                                                                               | Nouvel outil ou extension pour tous           |
| `.env.example`                                                                                       | Modèle des variables, versionné sans secret                                                                                                                                                                                                                                      | À chaque nouvelle variable                    |
| `.env`                                                                                               | Valeurs locales réelles, ignoré par Git                                                                                                                                                                                                                                          | Sur sa machine uniquement                     |

## 4. Qualité et conventions

Ces fichiers imposent le même style et les mêmes versions à tout le monde. `npm run check` les vérifie tous avant un commit.

| Élément                               | Rôle                                                                                              | Quand le modifier                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `eslint.config.mjs`                   | Règles Next (Core Web Vitals + TypeScript), règles de formatage désactivées au profit de Prettier | Nouvelle règle d'équipe                          |
| `.prettierrc.json`, `.prettierignore` | Formatage : 100 caractères par ligne, classes Tailwind triées                                     | Rarement                                         |
| `tsconfig.json`                       | Options TypeScript, alias `@/` vers `src/`                                                        | Rarement                                         |
| `.editorconfig`                       | Indentation 2 espaces, UTF-8, LF, pour tous les éditeurs                                          | Jamais                                           |
| `.gitattributes`                      | Fins de ligne LF dans Git, pour que Windows et Linux produisent les mêmes diffs                   | Nouveau type de fichier binaire                  |
| `.vscode/`                            | Formatage à l'enregistrement, correction ESLint, extensions recommandées                          | Nouvel outil commun                              |
| `.nvmrc`, `.npmrc`, `engines`         | Node 22 imposé ; `npm install` échoue sur une autre version ; versions de dépendances exactes     | Montée de version de Node (avec le `Dockerfile`) |

## 5. Dépendances

Toutes les versions sont fixées exactement. Stripe sert à la caution et au supplément de prolongation (`docs/payments.md`).

| Usage                     | Paquet                                                                                                               | Version        | État               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------ |
| Framework                 | `next`, `react`, `react-dom`                                                                                         | 16.4.0, 19.3.0 | Utilisé            |
| Style                     | `tailwindcss`                                                                                                        | 4              | Utilisé            |
| Base de données           | `@prisma/client`, `@prisma/adapter-pg`, `pg`                                                                         | 7.10.0, 8.23.1 | Utilisé            |
| Base de données (CLI)     | `prisma`                                                                                                             | 7.10.0         | Utilisé            |
| Validation                | `zod`                                                                                                                | 4.6.5          | Utilisé (`env.ts`) |
| Sécurité                  | `server-only`                                                                                                        | 0.0.1          | Utilisé            |
| Formulaires               | `react-hook-form`, `@hookform/resolvers`                                                                             | 7.89.0, 5.9.1  | Utilisé            |
| Authentification          | `better-auth`                                                                                                        | 1.7.7          | Utilisé            |
| Paiement                  | `stripe`                                                                                                             | 23.0.0         | À brancher         |
| Documents PDF (D61)       | `@react-pdf/renderer`                                                                                                | 4.9.2          | Utilisé            |
| Fichiers (permis, photos) | `@aws-sdk/client-s3`                                                                                                 | 3.1147.0       | Utilisé            |
| Tests                     | `vitest`                                                                                                             | 5.0.3          | Utilisé            |
| Outils                    | `tsx`, `dotenv`, `prettier`, `prettier-plugin-tailwindcss`, `eslint`, `eslint-config-next`, `eslint-config-prettier` | —              | Utilisé            |

## 6. Scripts npm

Au quotidien, trois commandes suffisent : `setup` une fois, `dev` pour travailler, `check` avant de commiter.

| Catégorie     | Commande                                                      | Rôle                                                          |
| ------------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| Installation  | `npm run setup`                                               | Tout installer et préparer la base                            |
| Développement | `npm run dev`                                                 | Serveur local sur http://localhost:3000                       |
| Développement | `npm run build`, `npm start`                                  | Build de production et lancement                              |
| Qualité       | `npm run check`                                               | Lint + format + types + tests                                 |
| Qualité       | `npm run lint`, `format`, `format:check`, `typecheck`, `test` | Chaque vérification seule                                     |
| Qualité       | `npm run test:db`                                             | Tests sur une vraie base (`locali_test`), Docker requis       |
| Base locale   | `npm run db:up`, `db:down`                                    | Démarrer / arrêter Postgres                                   |
| Schéma        | `npm run db:migrate`                                          | Créer et appliquer une migration après modification du schéma |
| Données       | `npm run db:seed`, `db:reset`                                 | Recharger les données de test ; tout vider et rejouer         |
| Exploration   | `npm run db:studio`                                           | Interface web pour parcourir la base                          |
| Production    | `npm run db:deploy`                                           | Appliquer les migrations avant une mise en ligne              |

## 7. Fichiers générés ou à ne pas modifier

Ces éléments sont produits par des outils. Les modifier à la main est inutile : ils sont réécrits.

| Élément                                                  | Produit par                                                        | Versionné                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `src/generated/prisma/`                                  | `prisma generate`                                                  | Non                                                                              |
| `.next/`                                                 | `next dev` / `next build`                                          | Non                                                                              |
| `next-env.d.ts`                                          | Next.js                                                            | Non                                                                              |
| `node_modules/`                                          | `npm install`                                                      | Non                                                                              |
| `package-lock.json`                                      | npm : verrouille les versions exactes                              | **Oui**, à commiter avec `package.json`                                          |
| `AGENTS.md`                                              | Next.js : consignes pour les assistants IA, réécrit par `next dev` | Oui                                                                              |
| `.agents/`, `.claude/`, `.windsurf/`, `skills-lock.json` | `prisma init` : skills pour assistants IA                          | Supprimés le 8 oct. 2026. `prisma init` les réinstalle : les supprimer à nouveau |
