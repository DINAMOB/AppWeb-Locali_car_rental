# Passation — Locali

État au 5 novembre 2026. À lire en premier si tu reprends le projet ; le reste de la doc est
référencé à la fin.

## 1. En deux phrases

Locali est une plateforme de location de voitures à La Réunion : un site public (flotte,
disponibilités, réservation), un espace client et un back-office admin, dans **une seule
application Next.js**. Le socle est en place (base, comptes, rôles, recherche, bilingue,
charte, réservation, back-office), avec un **paiement au comptoir** : le paiement en ligne n'est pas
codé.

## 2. Démarrer

```bash
nvm use            # ou fnm : Node 22 obligatoire (pas le Node 24 de MSYS2, voir §6)
npm run setup      # .env, dépendances, Postgres (Docker), migrations, données de test
npm run dev        # http://localhost:3000
```

Comptes de test (mot de passe `password123`) : `admin@example.com` (ADMIN),
`client@example.com` (CLIENT, une réservation). Détails : [README.md](../README.md).

Avant de déclarer une tâche finie : `npm run check` (lint, format, types, tests).

## 3. Stack et choix structurants

| Sujet       | Choix                                     | Pourquoi                                                                                     |
| ----------- | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| Application | Next.js 16 (App Router), une seule app    | Pages publiques indexables (SEO), back-office et API au même endroit, un seul déploiement    |
| Base        | PostgreSQL 18 + Prisma 7.10               | Contrainte anti-double-réservation en base ; Prisma 8 était en RC, donc écarté               |
| Auth        | Better Auth 1.7 (e-mail + Google)         | Bien documenté, adaptateur Prisma, rôles via champ additionnel                               |
| Langues     | next-intl 4, FR (défaut) + EN             | URL préfixées `/fr`, `/en` ; code en anglais, textes dans `messages/*.json`                  |
| Style       | Tailwind 4, jetons de couleur sémantiques | Clair + sombre sans code spécifique dans les composants                                      |
| Hébergement | **Non tranché** : Cloud Run ou VPS        | Le code ne dépend que de variables d'env ; même image Docker dans les deux cas               |
| Fichiers    | Client S3 (installé, pas encore utilisé)  | Portable (GCS, R2, Scaleway, MinIO) ; passer au SDK Google si Cloud Run (pas de clé à gérer) |

Next 16, Prisma 7, Zod 4, Tailwind 4 et next-intl 4 sont **plus récents que les données
d'entraînement des assistants IA** : les règles et pièges sont dans [AGENTS.md](../AGENTS.md).

## 4. Ce qui est fait

Le détail par page et par rôle est dans [docs/routes.md](routes.md).

- **Site public** : flotte, filtres, fiche voiture avec simulation du prix et disponibilité en direct.
- **Réservation** : récapitulatif précontractuel, contrôle du conducteur, CGL, contrat figé, e-mails.
  Paiement au comptoir, confirmé par l'agence.
- **Back-office** : véhicules, planning, rendez-vous, remises, réservations, états des lieux, dégâts,
  réparations, permis, recherche ANTAI, factures et avoirs, export CSV, journal d'audit.
- **Comptes** : e-mail et Google, 2FA (obligatoire pour les admins en production), suppression de
  compte, purge des données.

## 5. Ce qui reste, par ordre de priorité

1. **Informations de la société** dans `src/lib/legal-info.ts` : elles sont recopiées et figées sur
   les contrats et les factures. **À remplir avant la première vraie commande.**
2. **Textes juridiques** : les passages « À compléter » des CGL et de la confidentialité, le
   médiateur de la consommation. Liste complète : [docs/legal.md](legal.md) §7.
3. **Déploiement** : Cloud Run ou VPS, base de prod, secrets, domaine, déclencheur quotidien de
   `/api/cron/purge`.
4. **Annulation par le client** : attend les règles d'annulation (délais, montants remboursés).
5. **Paiement en ligne et caution** (Stripe) : fixer `expiresAt` dans `createBooking`, confirmer depuis
   le webhook ; au-delà de 7 jours, autorisation étendue (`docs/legal.md` §6).
6. **Back-office** : envoi des photos de véhicules, réservation créée par l'agence (comptoir,
   téléphone), assurance par véhicule.
7. **Technique** : `sitemap`, `robots`, en-têtes de sécurité, CI.

## 6. Pièges connus

- **Deux Node sur la machine du porteur** : celui de MSYS2 (v24) casse les modules natifs
  (« Node-API symbol … has not been loaded »). Utiliser le Node officiel 22.
- **`cacheComponents` (Next 16)** : session, base, `params`, `searchParams` et `new Date()` se
  lisent dans un composant sous `<Suspense>`, après `await connection()` si besoin. Ces erreurs
  n'apparaissent **qu'en dev**, pas au build : regarder `.next/dev/logs/next-development.log`.
- **Layouts ≠ protection** : Next rend layouts et pages en parallèle ; chaque page et Server
  Action appelle elle-même `requireUser()` / `requireAdmin()`.
- **Migrations** : la contrainte anti-chevauchement est écrite à la main dans `init` ; à
  recopier si on régénère les migrations. Prisma 7 ne lance plus le seed après un reset
  (`npm run db:reset` le fait).
- **Accès depuis un téléphone en dev** : autorisé par `allowedDevOrigins`, mais la connexion
  échoue car Better Auth n'accepte que `BETTER_AUTH_URL` (`localhost`).
- **Couleurs** : jamais de texte clair sur l'orange ; toujours les jetons (`text-muted`,
  `bg-primary`…), jamais `dark:` ni hex en dur.

## 7. Décisions à prendre (porteur du projet)

| Question                                                           | Impact                               |
| ------------------------------------------------------------------ | ------------------------------------ |
| Hébergement : Cloud Run ou VPS ?                                   | Base, stockage des fichiers, coûts   |
| Conserver un scan du permis, ou seulement ses informations ?       | RGPD, stockage (à voir avec juriste) |
| Facturation : toute tranche de 24 h entamée = 1 jour ? Tolérance ? | Calcul des prix (`rentalDays`)       |
| Heures d'ouverture de l'agence, supplément hors horaires ?         | Recherche, tarif                     |
| Catégories réelles de la flotte (liste provisoire : citadine…)     | Enum `VehicleCategory`               |
| Coordonnées de l'agence (adresse, téléphone, e-mail)               | Pied de page, mentions légales       |
| Police de titres de la charte ? Logo pour fond sombre ?            | Charte graphique                     |

## 8. Ancien site (Apps Script)

Des fichiers de l'ancienne version ont été partiellement transmis (envois tronqués). Ont été
repris : le logo, les règles d'envoi de fichiers, la référence `LOC-XXXXXX`, la recherche par
dates/heures, la barre mobile, le pied de page. **Restent à transmettre** : `Styles.html`, le
JavaScript serveur (règles de prix, suppléments, factures) et le logo pour fond sombre. Les
déposer dans un dossier `_reference/` (à exclure de Git) plutôt que dans un chat.

## 9. Où trouver quoi

| Document                                        | Contenu                                               |
| ----------------------------------------------- | ----------------------------------------------------- |
| [README.md](../README.md)                       | Démarrage, commandes, comptes de test, espaces et URL |
| [AGENTS.md](../AGENTS.md)                       | Règles de code (aussi lues par les assistants IA)     |
| [docs/legal.md](legal.md)                       | Obligations légales, RGPD, permis, todo de lancement  |
| [docs/charte-graphique.md](charte-graphique.md) | Couleurs, contrastes, mode sombre, typographie, logo  |
| [docs/google-sign-in.md](google-sign-in.md)     | Activer la connexion Google                           |
| [docs/structure.md](structure.md)               | Rôle de chaque fichier                                |
| [docs/routes.md](routes.md)                     | Pages et droits par rôle, liste des fonctionnalités   |
