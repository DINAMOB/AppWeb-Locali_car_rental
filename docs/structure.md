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

| Élément                                                                                                                                               | Rôle                                                                                                                                                                                                                                                            | Quand le modifier                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/app/`                                                                                                                                            | Pages et routes (App Router) : `layout.tsx`, `page.tsx`, `globals.css`                                                                                                                                                                                          | À chaque nouvelle page ou route API                                                                           |
| `src/lib/prisma.ts`                                                                                                                                   | Client Prisma unique, réservé au serveur (`server-only`)                                                                                                                                                                                                        | Rarement : options du client ou du pool                                                                       |
| `src/lib/env.ts`                                                                                                                                      | Lit et valide les variables d'environnement avec Zod ; l'app refuse de démarrer si l'une manque                                                                                                                                                                 | À chaque nouvelle variable (Stripe, S3…)                                                                      |
| `next.config.ts`                                                                                                                                      | Config Next : `output: "standalone"` pour Docker, `cacheComponents`, Tailwind via Turbopack                                                                                                                                                                     | Nouvelle option framework, domaines d'images                                                                  |
| `src/server/fleet-care.ts`, `src/server/storage.ts`                                                                                                   | Dossier véhicule : états des lieux, dégâts, réparations et leurs photos (bucket S3 privé, voir `docs/storage.md`)                                                                                                                                               | Nouvelle information de suivi des véhicules                                                                   |
| `src/lib/damage-plan.ts`, `src/components/fleet-care/damage-plan.tsx`                                                                                 | Plan des dégâts : voiture vue du dessus, flancs dépliés ; chaque dégât garde sa partie (`Damage.part`) et le point touché (`markX`, `markY`, unités du plan)                                                                                                    | Nouvelle partie du véhicule (enum `CarPart` + forme + traductions `FleetCare.parts`)                          |
| `src/lib/admin-tours.ts`, `src/components/admin/tour-guide.tsx`, `start-tour-button.tsx`, `/admin/tutorial`                                           | Visites guidées du back-office : étapes (page, élément visé, droit), bulle sur le vrai écran, visite en cours dans `sessionStorage`                                                                                                                             | Nouvelle étape, ou écran déplacé : mettre à jour `TOURS` et ses textes `Tutorial`                             |
| `src/lib/service-partner.ts`, `src/server/service-partner.ts`, `src/lib/document-token.ts`, `/admin/partner`, `/sign/[id]`, `/documents/invoice/[id]` | SAV Citroën (D34) : partenaire, réservation de courtoisie facturée au partenaire, liens signés vers le contrat et la facture                                                                                                                                    | Nouveau lien sans compte : un nouvel usage dans `DocumentPurpose`, jamais réutiliser un jeton                 |
| `src/lib/agency-rate.ts`, `src/components/admin/auto-submit-form.tsx`, `src/components/admin/daily-rate-form.tsx`                                     | Prix par jour convenu à l'agence (motif obligatoire, sans remise en plus), formulaire de recherche envoyé seul, tarif modifié depuis la fiche véhicule (D31)                                                                                                    | Un prix convenu passe toujours par `createBooking` (`negotiatedRate`)                                         |
| `src/lib/rental-places.ts`, `src/components/rental-places.tsx`, `getRentalPlaces`                                                                     | Lieux de départ et de retour sous les dates (agence, ou ceux du dernier avenant qui en fixe un)                                                                                                                                                                 | Nouveau lieu possible (livraison…) : un avenant, jamais un champ à part                                       |
| `src/server/google-calendar.ts`, `src/lib/google-calendar-sync.ts`                                                                                    | Agenda de la flotte écrit dans Google Agenda par l'API (compte de service), 10 s après un changement (`live_version`)                                                                                                                                           | Même texte que le flux `/api/calendar` : jamais de nom ni de téléphone                                        |
| `src/server/email-texts.ts`, `src/lib/email-texts.ts`, `src/server/email-previews.ts`, `src/instrumentation.ts`, `/admin/emails`                      | Textes des e-mails modifiables par l'agence (table `EmailText`), aperçu avec données fictives, chargement des textes au démarrage                                                                                                                               | Nouvel e-mail : l'ajouter à `EMAIL_GROUPS` et à `buildEmailPreview`                                           |
| `src/app/[locale]/admin/*/actions.ts`, `src/components/admin/`                                                                                        | Back-office : création et modification des véhicules, confirmation et annulation des réservations, vérification des permis (date et auteur enregistrés), rôles. Règles pures dans `src/lib/vehicle-form.ts`, `src/lib/booking-status.ts`, `src/server/roles.ts` | Nouvelle action admin : vérifier `requireAdmin()` dans l'action elle-même                                     |
| `src/app/[locale]/admin/bookings/[id]/_file/`, `admin/bookings/new/_steps/`                                                                           | Fiche réservation et réservation par l'agence découpées en blocs (dossiers `_` : hors routage). `_file/state.ts` calcule une fois où en est la réservation, chaque bloc rend sa partie                                                                          | Nouveau bloc : un fichier de plus, la page ne fait que lire et assembler                                      |
| `src/components/admin/agenda.tsx`, `fleet-watch.tsx`, `agenda-parts.tsx`                                                                              | Tableau de bord : agenda du jour et priorités, onglet Flotte et entretien, pièces communes (actions de ligne, plaque, icônes)                                                                                                                                   | Nouveau bloc du tableau de bord : un composant dans le fichier de son onglet                                  |
| `src/lib/discount-draft.ts`, `src/components/admin/discount-form*.tsx`                                                                                | Formulaire guidé des remises : réponses et champs envoyés (pur, testé), questions affichées                                                                                                                                                                     | Nouvelle question : un champ dans `Draft` et dans `discountFormFields`                                        |
| `vitest.config.mts`, `src/test/`, `*.db.test.ts`                                                                                                      | Tests sur une vraie base (`npm run test:db`) : base `locali_test` créée et migrée seule, vidée avant chaque test                                                                                                                                                | Nouvelle règle tranchée par la base : un test `*.db.test.ts`                                                  |
| `src/app/[locale]/(public)/book/`, `src/server/bookings.ts`, `src/lib/driver.ts`                                                                      | Réservation en ligne : récapitulatif précontractuel, éligibilité du conducteur (`/account/documents`), création `PENDING` (la base refuse les chevauchements, erreur `23P01` reconnue par `src/lib/booking-errors.ts`), e-mail de confirmation                  | Paiement de la location en ligne : fixer `expiresAt` dans `createBooking`                                     |
| `src/lib/booking-draft.ts`, `src/server/booking-drafts.ts`, `admin/bookings/new/_steps/drafts.tsx`                                                    | Brouillons de réservation de l'agence (D55) : étapes gardées, un par client, repris ou supprimés, purgés après 30 jours                                                                                                                                         | Nouveau paramètre des étapes : l'ajouter à `KEPT`                                                             |
| `src/server/contracts.ts`, `src/server/invoices.ts`, `src/lib/contract.ts`, `src/lib/invoice.ts`                                                      | Contrat figé à la commande et factures/avoirs émis à la confirmation, en JSON versionné (`schema: 1`) rendu par des pages imprimables. Numéros de facture tirés de `InvoiceCounter` dans la même transaction                                                    | Changer le contenu : nouvelle version de `schema`, sans modifier les documents déjà émis                      |
| `src/lib/rental-quote.ts`, `src/lib/discount.ts`, `src/server/discounts.ts`, `/admin/discounts`                                                       | Prix d'une location et remises : règle pure, la même dans le navigateur (simulation), sur le récapitulatif et dans `createBooking`. Disponibilité en direct : `/api/vehicles/[id]/availability`                                                                 | Nouvelle règle de prix : dans `quoteRental`, puis contrat et facture (nouvelle version de `schema`)           |
| `src/server/legal-documents.ts`, `src/lib/terms.ts`, `src/lib/legal-info.ts`, `/admin/legal`                                                          | Mentions légales (`LegalSettings`, une ligne) et versions publiées des CGL (`TermsVersion`), modifiables par le droit Juridique ; avant la première publication, valeurs de `legal-info.ts` et `messages/*.json` (Terms)                                        | Nouveau document juridique modifiable                                                                         |
| `src/server/driver-lookup.ts`, `/admin/drivers`                                                                                                       | Recherche du conducteur à une date donnée pour la désignation ANTAI                                                                                                                                                                                             | —                                                                                                             |
| `public/`                                                                                                                                             | Fichiers statiques servis tels quels : `brand/` (logo), `vehicles/` (photos des véhicules)                                                                                                                                                                      | Photo de véhicule : la déposer dans `public/vehicles/` et renseigner `Vehicle.imageUrl` (`/vehicles/nom.jpg`) |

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

| Élément                              | Rôle                                                                                                                                     | Quand le modifier                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `scripts/setup.mjs`                  | Installation en une commande (`npm run setup`) : vérifie Node 22 et Docker, crée `.env`, installe, lance Postgres, migre, charge le seed | Nouvelle étape d'installation (ex. bucket S3) |
| `docker-compose.yml`                 | Services locaux : `db` (Postgres 18), `mail` (Mailpit), `storage` (S3Mock) par défaut ; `cache` (Redis 8) et `app` via profils           | Nouveau service local                         |
| `Dockerfile`                         | Image de production (dépendances, build, exécution) à partir de `node:22-alpine`, plus une étape `tools` (migrations, premier admin)     | Changement de version de Node, étape de build |
| `docker-compose.prod.yml`, `deploy/` | Production sur un VPS : app, PostgreSQL, Caddy (`deploy/Caddyfile`), modèle de variables, sauvegarde (`docs/deploy-ovh.md`)              | Nouveau service en production                 |
| `scripts/make-admin.ts`              | Nomme le premier admin en production (`npm run make-admin -- <e-mail>`), inscrit au journal d'audit                                      | —                                             |
| `scripts/make-owner.ts`              | Nomme le propriétaire (`npm run make-owner -- <e-mail>`) ; l'ancien redevient admin avec tous les droits. Journal d'audit                | —                                             |
| `.dockerignore`                      | Exclut `node_modules`, `.next`, `.env*` et le client généré de l'image                                                                   | Nouveau dossier lourd ou secret               |
| `.devcontainer/`                     | Environnement complet dans Docker pour VS Code : Node 22, Postgres, extensions, seed au démarrage                                        | Nouvel outil ou extension pour tous           |
| `.env.example`                       | Modèle des variables, versionné sans secret                                                                                              | À chaque nouvelle variable                    |
| `.env`                               | Valeurs locales réelles, ignoré par Git                                                                                                  | Sur sa machine uniquement                     |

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
