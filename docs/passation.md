# Passation — Locali

État au 12 novembre 2026. À lire en premier si tu reprends le projet ; le reste de la doc est
référencé à la fin.

## 1. En deux phrases

Locali est une plateforme de location de voitures à La Réunion : un site public (flotte,
disponibilités, réservation), un espace client et un back-office admin, dans **une seule
application Next.js**. Le socle est en place (base, comptes, rôles, recherche, bilingue,
charte, réservation, back-office). La caution est bloquée en ligne (Stripe) ou sur place, la location
est **payée au comptoir** à la récupération du véhicule. Stripe est codé mais jamais testé avec de vraies clés.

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

| Sujet       | Choix                                     | Pourquoi                                                                                                            |
| ----------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Application | Next.js 16 (App Router), une seule app    | Pages publiques indexables (SEO), back-office et API au même endroit, un seul déploiement                           |
| Base        | PostgreSQL 18 + Prisma 7.10               | Contrainte anti-double-réservation en base ; Prisma 8 était en RC, donc écarté                                      |
| Auth        | Better Auth 1.7 (e-mail + Google)         | Bien documenté, adaptateur Prisma, rôles via champ additionnel                                                      |
| Langues     | next-intl 4, FR (défaut) + EN             | URL préfixées `/fr`, `/en` ; code en anglais, textes dans `messages/*.json`                                         |
| Style       | Tailwind 4, jetons de couleur sémantiques | Clair + sombre sans code spécifique dans les composants                                                             |
| Hébergement | **VPS OVHcloud**, domaine `locali.re`     | Docker compose + Caddy (HTTPS) ; guide [docs/deploy-ovh.md](deploy-ovh.md), choix [docs/decisions.md](decisions.md) |
| Fichiers    | Bucket S3 privé (photos, états des lieux) | Portable (GCS, R2, Scaleway, MinIO) ; passer au SDK Google si Cloud Run (pas de clé à gérer)                        |

Next 16, Prisma 7, Zod 4, Tailwind 4 et next-intl 4 sont **plus récents que les données
d'entraînement des assistants IA** : les règles et pièges sont dans [AGENTS.md](../AGENTS.md).

## 4. Ce qui est fait

Le détail par page et par rôle est dans [docs/routes.md](routes.md).

- **Site public** : flotte, filtres, fiche voiture avec simulation du prix et disponibilité en direct.
- **Réservation** : récapitulatif précontractuel, contrôle du conducteur (jeunes conducteurs avec caution
  majorée), CGL, contrat figé et signé en ligne, e-mails. Aussi prise par l'agence (`/admin/bookings/new`).
- **Caution et paiement** ([docs/payments.md](payments.md)) : caution bloquée en ligne (Stripe) à partir de 5 jours
  avant le départ ou autorisée sur place, ce qui confirme la réservation ; total encaissé à la récupération
  (facture) ; pas de remise des clés sans les deux.
- **Prolongation** : demandée par le client ou faite par l'agence, avenant au contrat, supplément payable en
  ligne ou sur place.
- **Back-office** : véhicules et photos, planning, rendez-vous, entretien (contrôle technique, révision),
  à-faire du jour, flux Google Agenda, remises, réservations, états des lieux, dégâts, réparations, remise en
  service après retour, permis, recherche ANTAI, factures et avoirs, export CSV, journal d'audit.
- **Assurance par véhicule** : assureur, n° de contrat, franchise, échéance ; alerte, recopiée sur le
  contrat, bloque la remise des clés si elle finit avant le retour.
- **Comptes** : e-mail et Google, 2FA (obligatoire pour les admins en production), export de ses données
  (JSON), suppression de compte, purge des données.

## 5. Ce qui reste, par ordre de priorité

1. **Informations de la société** dans `src/lib/legal-info.ts` : elles sont recopiées et figées sur
   les contrats et les factures. **À remplir avant la première vraie commande.**
2. **Textes juridiques** : les passages « À compléter » des CGL et de la confidentialité, le
   médiateur de la consommation. Liste complète : [docs/legal.md](legal.md) §7.
3. **Mise en ligne** : fichiers prêts (`docker-compose.prod.yml`, `deploy/`) ; reste à commander le VPS
   OVHcloud et à suivre [docs/deploy-ovh.md](deploy-ovh.md) (DNS, secrets, premier admin, cron).
4. **Annulation par le client** : attend les règles d'annulation (délais, montants remboursés).
5. **Stripe en vrai** : clés et webhook (`docs/payments.md`), test avec de vraies cartes de test ;
   autorisation étendue pour les cautions au-delà de 7 jours (`docs/legal.md` §6). Paiement de la location
   en ligne (et non au comptoir) : à décider ; il faudrait alors fixer `expiresAt` dans `createBooking`.
6. **RGPD** : e-mail de contact RGPD, envoi du scan du permis (selon la décision §7).
7. **Technique** : surveiller la CI au premier passage sur GitHub.

## 6. Pièges connus

- **Deux Node sur la machine du porteur** : celui de MSYS2 (v24) casse les modules natifs
  (« Node-API symbol … has not been loaded »). Utiliser le Node officiel 22.
- **Tests sous Windows** : lancés depuis `c:\…` (lettre minuscule, ce que fait VS Code), tous les
  fichiers échouent avec « Cannot read properties of undefined (reading 'config') » : Vitest se
  charge deux fois. Lancer depuis `C:\…` (`cd C:\msys64\...`).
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
