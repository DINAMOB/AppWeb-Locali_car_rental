# Locali

Plateforme de location de voitures — Next.js 16, Prisma 7, PostgreSQL 18.

**Reprise du projet : commencer par [docs/passation.md](docs/passation.md).**

Rôle de chaque fichier, classé par catégorie : [docs/structure.md](docs/structure.md).
Obligations légales et données de permis (RGPD) : [docs/legal.md](docs/legal.md).
Activer la connexion avec Google : [docs/google-sign-in.md](docs/google-sign-in.md).
Envoi d'e-mails (SMTP, Mailpit en local) : [docs/email.md](docs/email.md).
Couleurs, typographie et logo : [docs/charte-graphique.md](docs/charte-graphique.md).

## Démarrer en 2 minutes

### Option A — sur ta machine

Prérequis : **Node 22** (`nvm use` lit `.nvmrc`) et **Docker Desktop lancé**.

```bash
git clone <repo> && cd <repo>
npm run setup   # .env, dépendances, Postgres, migrations, données de test
npm run dev     # http://localhost:3000
```

`npm run setup` peut être relancé sans risque.

### Option B — Dev Container (rien à installer sauf Docker)

VS Code → extension _Dev Containers_ → **Reopen in Container**.
Node 22, Postgres, extensions et données de test sont prêts à l'ouverture.

## Commandes utiles

| Commande             | Rôle                                                         |
| -------------------- | ------------------------------------------------------------ |
| `npm run dev`        | Serveur de développement                                     |
| `npm run check`      | Lint + format + types + tests (à lancer avant chaque commit) |
| `npm run format`     | Formate tout le code (Prettier)                              |
| `npm run db:migrate` | Crée/applique une migration après modif du schéma            |
| `npm run db:seed`    | Recharge les données de test                                 |
| `npm run db:reset`   | Vide la base, rejoue migrations + seed                       |
| `npm run db:studio`  | Interface web pour explorer la base                          |
| `npm run db:down`    | Arrête Postgres                                              |

Profils Docker optionnels :

```bash
docker compose --profile cache up -d        # + Redis
docker compose --profile app up -d --build  # + l'app en conteneur (image de prod)
```

## Données de test

`prisma/seed.ts` crée 3 véhicules et deux comptes (mot de passe `password123`) :

| Compte               | Rôle   | Accès                                           |
| -------------------- | ------ | ----------------------------------------------- |
| `admin@example.com`  | OWNER  | http://localhost:3000/fr/admin                  |
| `client@example.com` | CLIENT | http://localhost:3000/fr/account, 1 réservation |

## Langues et espaces

Site en français (`/fr`, par défaut) et anglais (`/en`). Textes dans `messages/*.json`.

| Espace    | URL                        | Accès                  |
| --------- | -------------------------- | ---------------------- |
| Public    | `/`, `/cars`, `/cars/[id]` | Tout le monde          |
| Connexion | `/sign-in`, `/sign-up`     | Tout le monde          |
| Client    | `/account/...`             | Connecté               |
| Admin     | `/admin/...`               | Rôle ADMIN (sinon 404) |

## Base de données

- Schéma : `prisma/schema.prisma`, config CLI : `prisma7.config.ts`.
- L'app ne dépend que de `DATABASE_URL` (et `DIRECT_URL` pour les migrations) :
  même code en local, sur un VPS, Neon ou Cloud SQL.
- **Anti-double-réservation** : la contrainte `Booking_no_overlap` est écrite à la main
  dans la migration `init` (Prisma ne sait pas l'exprimer). Une réservation `PENDING`
  ou `CONFIRMED` bloque le créneau ; `CANCELLED` / `COMPLETED` le libèrent. À conserver
  si les migrations sont régénérées.
- Montants en **centimes** (`Int`), dates en `timestamptz`.

## Conventions

- Node 22 imposé (`engines` + `.npmrc`), versions de dépendances exactes.
- Fins de ligne LF (`.gitattributes`), formatage Prettier à l'enregistrement (`.vscode/`).
- Le code serveur qui touche la base importe `@/lib/prisma` (marqué `server-only`).

## Assistants IA

`AGENTS.md` contient les consignes du projet pour les assistants de code (Codex, Cursor,
Copilot…) ; `CLAUDE.md` l'importe pour Claude Code. Le bloc `nextjs-agent-rules` en tête
est géré par `next dev` : écrire en dessous.

## Déploiement

Production : VPS OVHcloud et `locali.re`, pas à pas dans [docs/deploy-ovh.md](docs/deploy-ovh.md)
(`docker-compose.prod.yml` : site, PostgreSQL, Caddy pour le HTTPS). Les migrations passent par
l'étape `tools` de l'image avant chaque mise à jour. Choix et alternatives : [docs/decisions.md](docs/decisions.md).
