<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Locali — consignes pour les assistants IA

Plateforme de location de voitures. Application Next.js unique (pages + API + back-office),
PostgreSQL via Prisma. Déployable telle quelle sur Cloud Run, un VPS ou docker compose.

## Stack (versions plus récentes que tes données d'entraînement : voir `package.json`)

- Next.js : lire `node_modules/next/dist/docs/` avant d'écrire du code Next.
- Prisma 7 : l'API diffère de Prisma 5/6 (section ci-dessous).
- Zod 4 : `z.url()`, `z.email()` (plus `z.string().url()`).
- Tailwind 4 : config en CSS (`globals.css`), pas de `tailwind.config.js`.
- Node : imposé par `engines` + `.npmrc` (`engine-strict`).
- next-intl : locale lue via `next/root-params`, pas de `setRequestLocale`.
- Better Auth : tables `User/Session/Account/Verification` écrites à la main.

Stripe : caution et supplément de prolongation (`docs/payments.md`). Ne pas ajouter de dépendances
équivalentes à celles en place (NextAuth, multer…) sans le demander.

## Commandes

- `npm run setup` — installation complète (Docker requis). Relançable.
- `npm run dev` — serveur local, http://localhost:3000.
- `npm run check` — lint + format + types + tests. **Doit passer avant de déclarer une tâche finie.**
- `npm run test:db` — tests sur une vraie base (`*.db.test.ts`, base `locali_test` vidée à chaque test,
  Docker requis). À lancer après toute modification des réservations, rendez-vous ou prolongations.
- `npm run db:migrate -- --name <nom>` — après toute modification de `prisma/schema.prisma`.
- `npm run db:reset` — repart d'une base vide (migrations + seed).

## Prisma 7 : ce qui change

- Le client est **généré dans `src/generated/prisma/`**. Importer depuis
  `@/generated/prisma/client`, jamais depuis `@prisma/client`.
- Un **driver adapter est obligatoire** (`@prisma/adapter-pg`). Ne jamais instancier
  `new PrismaClient()` sans `adapter` ; dans l'app, utiliser le singleton `@/lib/prisma`.
- La config CLI est dans **`prisma7.config.ts`** (URL de connexion, migrations, seed).
  `schema.prisma` n'a plus de `url` dans `datasource`.
- Le seed est déclaré dans `prisma7.config.ts` (`migrations.seed`), pas dans `package.json`.

## Langue

- **Code en anglais** : noms de fichiers, dossiers de routes, variables, fonctions, modèles
  Prisma, commentaires, messages de commit.
- **Site multilingue** : aucun texte affiché en dur dans les composants. Tout texte visible
  passe par les fichiers de traduction (`messages/<locale>.json`), y compris les e-mails
  et les messages d'erreur montrés à l'utilisateur.
- Dates, montants et nombres formatés selon la langue de l'utilisateur (`Intl`), jamais
  à la main.

### Comment traduire (next-intl)

- Langues : `fr` (défaut) et `en`, définies dans `src/i18n/routing.ts`. Toutes les URL
  commencent par la langue : `/fr/cars`, `/en/cars`.
- Ajouter un texte = ajouter la clé dans **`messages/fr.json` et `messages/en.json`**. Les clés
  sont typées (`src/i18n/global.d.ts`) et un test vérifie que les deux fichiers ont les
  mêmes clés.
- Server Component synchrone : `useTranslations("Namespace")`. Async : `await getTranslations(...)`.
  Montants : `formatCents(format, cents)` (`@/lib/money`) avec `getFormatter()`/`useFormatter()`.
- Liens et redirections : `Link`, `redirect`, `useRouter` de **`@/i18n/navigation`** (gardent
  la langue), jamais ceux de `next/link` ou `next/navigation`.
- Fuseau horaire d'affichage : `Indian/Reunion` (`src/i18n/request.ts`).

## Authentification et rôles (Better Auth)

- Rôles en base : `CLIENT` (défaut), `ADMIN`, `OWNER` (propriétaire, un seul : tous les droits,
  seul à gérer l'équipe) et `DEVELOPER` (la personne qui gère le serveur : tous les droits du propriétaire plus `/developer` ;
  ne fonctionne qu'à travers le VPN, où il s'ouvre sans mot de passe : `src/lib/vpn-sign-in.ts`,
  `developerAccessAllowed`, `src/server/vpn.ts` ; nommé par `npm run make-developer`, jamais depuis le site). Un visiteur non connecté n'a pas de rôle.
- Un `ADMIN` n'ouvre que les domaines de `User.adminPermissions` (`BOOKINGS`, `FLEET`, `PAYMENTS`,
  `CUSTOMERS`, `MARKETING`, `LEGAL`, `AUDIT`, `src/server/roles.ts`), cochés par le propriétaire dans
  `/admin/users`, ou ceux de son rôle d'équipe (`StaffRole`, créé par le propriétaire) : toujours lire les droits
  par `effectivePermissions`. Nouvelle page admin = `requireAdmin("<DOMAINE>")` et entrée de menu filtrée par `can()`.
- Double authentification obligatoire pour l'équipe en production (`mustSetUpTwoFactor`), sauf compte dispensé
  par le développeur (`User.twoFactorOptional`, `input: false`, D29) : ne jamais le laisser modifier ailleurs.
- Droits spéciaux (D64, `src/lib/special-grants.ts`) : donnés par le développeur seul (`/admin/users`), lus en base par
  `hasSpecialGrant`, jamais dans la session ni déclarés à Better Auth. Supprimer une réservation : `deleteBookingForGood`.
- Visites guidées (`src/lib/admin-tours.ts`, D30) : elles visent des repères des écrans (`data-tour`, ids). En
  retirer ou déplacer un = mettre à jour `TOURS` ; une visite ne clique et ne modifie jamais rien.
- Deux environnements (D66) : un membre de l'équipe connecté est renvoyé vers `/admin` depuis les pages client
  (`StaffToConsole`, à poser sur toute nouvelle page client), sauf « Voir en tant que client » (`/admin/site`, cookie
  `locali_view_as`). Message du site : `CustomerChrome`. Thème de saison (D69) : `SeasonDecor`, animé seulement sur les pages `seasonPlace` = « full ».
- `role` est déclaré `input: false` dans `src/lib/auth.ts` : un utilisateur ne peut pas se
  l'attribuer. Seul du code serveur (action du propriétaire, seed, `make-admin`, `make-owner`)
  change un rôle.
- **Chaque page et chaque Server Action protégée appelle `requireUser()`, `requireAdmin(domaine)`
  ou `requireOwner()`** (`src/server/auth.ts`). Les layouts `account/` et `admin/` ne protègent rien : Next les rend
  en parallèle des pages. `src/proxy.ts` ne fait qu'une redirection rapide basée sur le cookie.
- Un client ne lit que ses données : filtrer par `user.id` venant de `requireUser()`, jamais
  par un id reçu du navigateur.
- Avec `cacheComponents`, toute lecture de session, de base, de `params` ou de l'URL se fait
  dans un composant enfant entouré de `<Suspense>` (voir les pages existantes). Les lectures
  de base sans session commencent par `await connection()`, de même que tout `new Date()`,
  `Date.now()` ou `Math.random()` dans un Server Component (sinon erreur « current time » en
  dev : l'heure serait figée au pré-rendu).
- Redirection après connexion : `?next=` passe par `safeRedirectPath()` (pas de redirection
  vers un autre site).

- Liens de `/verify-email` : seulement pour la personne connectée au compte (`emailLinkRefusal`, D67) ; ne jamais les
  rouvrir à un visiteur. Entrer dans l'équipe demande une adresse confirmée ; en sortir retire tout (`setUserRole`).

## Couleurs (charte)

Palette et rôles définis dans `src/app/globals.css`, expliqués (avec la typographie et les
formes) dans `docs/charte-graphique.md`. Utiliser les **jetons sémantiques**
(`text-muted`, `bg-primary`, `text-link`, `bg-surface`, `border-field`, `text-danger`,
`bg-selected`, `border-accent`, `bg-inverse`…), pas les couleurs `brand-*` ni des hex en dur.
Formes récurrentes dans `src/components/ui.ts` (`BUTTON_PRIMARY`, `LABEL`, `NAV_LINK`,
`ACTION_LINK`) ; composants `SectionHead` et `VehicleCard`.

- **Jamais de texte blanc sur l'orange** (#F2641E, 3,2:1 ; orange clair des boutons #F5834B, 2,6:1) : les boutons portent du texte encre
  via `text-primary-foreground`. Ne pas écrire `text-white`.
- **États du back-office** : `success` (vert), `info` (bleu), `warning` (ambre), `danger` (rouge), D42.
  Uniquement pour un état, jamais décoratif ; le mot dit toujours l'état. Pas de dégradé.
- **Mode sombre** : géré uniquement par les jetons (`[data-theme="dark"]` dans `globals.css`).
  Ne jamais utiliser `dark:` dans les composants ni `bg-white` / couleurs en dur.
- Pas d'`opacity-*` pour éclaircir du texte : ça casse le contraste.
- **Champs de formulaire** : `Field` (`src/components/field.tsx`) avec `FIELD_CONTROL` / `FIELD_PICKER`, libellé
  dans le cadre, étoile automatique si `required` (jamais « (facultatif) »), rouge si refusé. Erreur du serveur :
  `useFieldError` (`src/lib/form-errors.ts`) ramène sur le champ. Date de fin : `DateField after="<début>"`.
  Adresse : `AddressField` (suggestions, ne bloque jamais).

## Règles d'architecture

- **Accès base uniquement côté serveur** : Server Components, Server Actions, Route Handlers.
  `@/lib/prisma` et `@/lib/env` importent `server-only` ; ne pas contourner.
- **Variables d'environnement** : toute nouvelle variable est ajoutée à la fois dans
  `src/lib/env.ts` (validation Zod), `.env.example` et, si besoin, `docker-compose.yml`.
  Ne jamais lire `process.env` directement dans le code applicatif.
- **Argent en centimes** (`Int`, suffixe `Cents`). Jamais de `Float` pour un montant.
- **Dates en `timestamptz`** (`@db.Timestamptz(3)`), stockées en UTC.
- **Logique métier** (calcul de prix, disponibilité, réservation) dans `src/server/`,
  indépendante de Next, pour pouvoir l'extraire plus tard en API séparée.
- L'app ne doit dépendre que de variables d'environnement pour ses services externes
  (base, stockage S3, Stripe) : aucun nom d'hébergeur en dur.

## Réservations : règle critique

La migration `prisma/migrations/20261008000000_init/migration.sql` contient, écrites à la
main, deux contraintes que Prisma ne sait pas exprimer :

- `Booking_no_overlap` : deux réservations `PENDING` ou `CONFIRMED` d'un même véhicule ne
  peuvent pas se chevaucher (intervalle `[début, fin)`, donc bout à bout autorisé).
- `Booking_endAt_after_startAt` : la fin est après le début.

Conséquences :

- Ne **jamais** vérifier la disponibilité seulement en applicatif puis insérer : laisser la
  base trancher et traduire l'erreur Postgres `23P01` (exclusion_violation) en message
  « véhicule indisponible ». Vérifier la forme exacte de l'erreur remontée par Prisma
  avec un test avant de s'y fier.
- Si les migrations sont régénérées ou squashées, **recopier ces contraintes**.
- Réserver en ligne demande une adresse confirmée (`emailVerified`, `createBookingAction`, D23) ; ni la
  réservation sans compte (confirmée par son lien) ni celle de l'agence ne sont concernées.
- **Tout au comptoir (D32)** : une réservation est créée `CONFIRMED`, caution `ON_SITE`. Seule la réservation
  sans compte reste `PENDING` jusqu'à son lien, et expire seule (`expireStaleBookings`). Non-présentation :
  l'agence annule à la main (motif `noShow`), jamais d'annulation automatique d'une réservation confirmée.
  Les délais et frais des CGL (non-présentation, annulation, pourcentage) sont dans `RENTAL_POLICY` :
  si les CGL changent, les changer au même endroit.
- Départ ou retour de nuit (D62, `src/lib/night-hours.ts`, 19 h à 7 h) : en ligne seulement, reste `PENDING`
  (`needsApproval`) jusqu'à `approveNightBooking` ; sinon annulée une heure après la demande (`approvalDueAt`, `nightApprovalDue`, motif `notApproved`). Tout code qui
  confirme une réservation en attente doit en tenir compte.
- La recherche de disponibilité (`listAvailableVehicles`, `src/server/vehicles.ts`) applique
  la même règle que la contrainte : la modifier aux deux endroits ensemble.
- Les rendez-vous véhicule (`VehicleAppointment` : contrôle technique, garage…) bloquent aussi
  le créneau. Aucune contrainte ne couvre deux tables : `createBooking` et `createAppointment`
  (`src/server/appointments.ts`) verrouillent la ligne du véhicule (`lockVehicle`) puis vérifient
  l'autre table. La recherche de disponibilité et le planning les excluent aussi.
  Sans date de fin (D73) : `endAt` = `OPEN_END`, affiché par `knownEnd`, jamais la date brute.
- Heures saisies = heure de l'agence (La Réunion, UTC+4 sans heure d'été) :
  `agencyDateTime()` dans `src/lib/rental-search.ts`. Jours facturés : `rentalDays()`,
  toute tranche de 24 h entamée compte pour un jour.
- Chaque réservation a une référence client `LOC-XXXXXX` (`generateBookingReference()`),
  unique en base ; en cas de conflit à l'insertion, en générer une autre.

- Verrous : la ligne de la réservation d'abord (`FOR UPDATE`), puis `lockVehicle`, partout (D67) ; l'ordre inverse crée des
  interblocages. Remise des clés, annulation, paiement, prolongation et changement de véhicule relisent la réservation sous ce verrou.
- Permis vérifié = celui du conducteur **du contrat** (`licenseVerifiedFor`), jamais `licenseVerifiedAt` seul.
  Fiche client corrigée après la commande : `correctBookingDriver` (D72), avant la remise des clés, par avenant.
- Quota en ligne par boîte mail (`nom+1@` compris) ; une voiture non récupérée compte jusqu'à sa date de retour.
- Prolongation acceptée seule : permis et contrôle technique couvrent le retour, voiture en service ; sinon demande.

## Prix et remises

- Un seul calcul : `quoteRental()` (`src/lib/rental-quote.ts`), pur, utilisé par la simulation dans
  le navigateur, le récapitulatif, la liste et `createBooking`. Ne jamais recalculer `jours × tarif`.
- Remises (`/admin/discounts`, `src/lib/discount.ts`) : en pourcentage entier, jamais cumulées, la
  meilleure pour le client est retenue. C'est la date de départ qui compte, pas celle de la commande.
- Une remise peut être réservée à un client. Toujours passer par `listActiveDiscounts(userId, now, code)`,
  avec l'id de la session : c'est cette requête qui l'empêche d'atteindre le navigateur d'un autre.
- Code promo (`Discount.code`, `normalizeDiscountCode`) : une remise avec code ne s'applique que si le client
  l'a saisi sur `/book` (`?code=`) ; le code suit jusqu'à `createBooking` (`terms.promoCode`).
- `totalCents` est **après remise**. La remise est copiée sur la réservation, le contrat et la facture :
  modifier une règle ne change jamais un document émis.
- Offre parue après la commande : le client la demande (`src/lib/discount-request.ts`), un admin
  décide. Réservations `PENDING` seulement. Ne jamais parler de « rétractation » à l'écran : la
  location de voiture n'y ouvre pas droit (L221-28 12°), c'est un geste commercial.
- Annulation demandée par le client (`src/server/cancellation-requests.ts`) : possible seulement dans le délai des CGL
  (art. 11), donc de droit : l'admin l'enregistre (`cancelBooking`, qui clôt la demande), jamais de bouton « refuser ».
  Jamais de remboursement automatique ni de « rétractation ».
- `createBooking` refuse la commande si le total diffère de celui du récapitulatif (`priceChanged`).
- Prix par jour convenu au comptoir (D31, `src/lib/agency-rate.ts`) : agence seulement, motif obligatoire
  (`Booking.dailyRateNote`), remplace tarif **et** remises ; ne modifie jamais `Vehicle.dailyRateCents`.
- Remises par jour de départ (`Discount.days`, `Discount.weekdays`) : jour lu à l'heure de l'agence, liste vide = aucune limite.
- Options de véhicule (D47, `RentalOption`, `src/lib/rental-options.ts`, `src/server/rental-options.ts`) : propres à une voiture
  ou du catalogue activées par voiture ; prix par jour **jamais remisé**, passé en 4e argument de `quoteRental`. `createBooking`
  ne reçoit que des ids et relit les prix (`listVehicleOptions`) ; copiées sur `BookingOption`. Tout recalcul du total les rajoute.
- Forfaits (D54) : option globale d'unité `RENTAL`, proposée avec tous les véhicules, facturée une fois. Tout calcul d'option
  passe par `optionTotalCents` (jamais `jours × dailyRateCents`) ; une prolongation ne les refacture pas (`optionsDailyCents`).

## Réservation prise par l'agence

- Une étape par écran (D70, `src/lib/agency-steps.ts`) : client, permis, véhicule, récapitulatif, puis état des lieux et contrat
  sur la fiche. Scan (`src/lib/id-scan.ts`) lu dans le navigateur, jamais envoyé ni gardé ; date d'obtention du permis = verso, jamais 4a.
- Fiche réservation (D71) : une étape à l'écran (`StepTabs`), le reste en blocs repliés (`FileFold`) ; nouvelle partie = un bloc,
  avec un id (un lien `#id` l'ouvre, `OpenOnHash`). Textes au plus court. Retour sans kilométrage : jamais bloqué, rappelé (`returnMileageMissing`).
- Barre du téléphone de l'équipe : `ConsoleTabs`, la même sur le site et dans le back-office ; jamais deux menus.
- Brouillons (D55, `src/server/booking-drafts.ts`) : l'adresse des étapes, un par client, jamais de blocage du
  véhicule ; supprimé à la commande de ce client. Nouveau paramètre des étapes = l'ajouter à `KEPT` (`src/lib/booking-draft.ts`).
- `/admin/bookings/new` passe par `createBooking`, comme en ligne. `Booking.createdByStaffName` indique
  qui l'a prise ; pas de case CGL (D85, `termsAcceptedAt` nul) : le client les accepte en signant le contrat. Un compte créé par l'agence n'a pas de mot de passe :
  le client le choisit par l'e-mail de réinitialisation, jamais transmis à l'agence.
- **Location sur contrat papier** (D28, `src/lib/paper-booking.ts`) : départ passé (un an au plus), même
  `createBooking` (verrou, contrainte, contrat). Créée CONFIRMED, caution ON_SITE, état des lieux de départ
  daté du départ, véhicule et dates seulement (`createPaperRentalAction`, fiche client commune `paperRentalsClient`, relevés facultatifs : `Inspection.mileageKm`/`fuelEighths` peuvent être nuls), rien de signalé « à compléter » ensuite (`isPaperRental`) ; terminée = retour daté du retour et COMPLETED, sans toucher `inService`. Aucun e-mail. Case SAV (`terms.partner`) : date de retour facultative (D42), bon de commande possible plus tard.
- **Client sans e-mail** : adresse factice `client-<id>@sans-email.invalid` (`noEmailAddress`). `sendEmail`
  n'envoie rien vers `.invalid` ; afficher l'adresse avec `ClientEmail`, jamais brute.

## SAV Citroën (D34, D40)

- Véhicule de courtoisie : `createBooking` avec `terms.partner` (agence seulement) : tarif lu dans `ServicePartner`,
  sans remise ni caution. Onglet `/admin/sav` (`src/server/sav.ts`).
- Bon de commande (D40) : numéro, immatriculation du véhicule du client (`partnerVehiclePlate`) **et** n° d'ordre de
  réparation (`partnerRepairOrder`). Sans les trois la réservation reste `PENDING` ;
  `confirmPartnerOrder` la confirme, signe pour l'agence et envoie le contrat au client.
  Prêt recopié du papier (D75) : la voiture peut être sortie, ou rendue, sans bon (`PENDING`) : « sortie » se lit par `outNow`,
  jamais `CONFIRMED` seul ; déjà rendue, la saisie du bon clôt et facture, sans jamais envoyer d'e-mail au partenaire (D81).
  Contrainte `Booking_partner_has_order_number` (migration `sav_order`) : la recopier si les migrations sont régénérées.
- Scan du bon : photo lue dans le navigateur (tesseract.js, fichiers servis par `/ocr`, copiés par
  `scripts/copy-ocr-assets.mjs`, CSP `wasm-unsafe-eval`) ; une proposition que l'agence vérifie, jamais enregistrée seule.
- Facture au partenaire **à la réception** : l'état des lieux de retour l'émet (`recordInspection`) et l'action l'envoie.
  Remise des clés sans facture préalable (`paid` vrai pour `billedToPartner`).
- Le client d'un prêt n'a que son contrat (D76), affiché sans aucun prix (D82, page et PDF) : ni prix, ni caution, ni facture dans son compte, ses e-mails ou son export.
- Liens sans compte (`documentToken`) : un usage par lien (`contract-sign`, `partner-invoice`). La page revérifie
  le jeton et l'action aussi ; le signataire est le client de la réservation, jamais un nom reçu du formulaire.
- Contrat pris à l'agence (D86) : jamais de lien de signature envoyé à la création ; l'agence choisit à l'étape contrat, sur place ou par
  e-mail (`CustomerSignTurn`), et le client reçoit le contrat signé. Bon SAV saisi plus tard : le lien part seul.
- **Retour non connu après coup (D77)** : `rescheduleBooking` avec `end: null`, prêt SAV non facturé seulement, par avenant
  (`schedule.endAt` nul) ; la réception fixe la fin et le prix.
  Aussi depuis la prolongation, même sur un prêt déjà prolongé (D80).
- « En location » à l'écran = `onHire` (D79, `src/server/appointments.ts`), partout la même règle ; `outNow` reste celle du blocage.
- **Sans date de fin (D42)** : `Booking.endAt` nul pour une location SAV dont le retour n'est pas connu ; la réception
  fixe la fin et le prix. Contrainte `Booking_open_end_sav` (migration `sav_open_end`) : la recopier si les migrations
  sont régénérées. Fin nulle = jamais finie : filtres `endsAfter` / `endedBefore` (`src/lib/open-end.ts`), jamais
  `endAt: { gt }` seul sur une réservation. Elle ne demande que son départ libre et tient la voiture jusqu'à la
  prochaine réservation ou le prochain rendez-vous (`Booking.holdUntil`, `openEndHold`, nul = pour toujours) ; disponibilité
  par `holdsAfter`. `Booking_no_overlap` lit `COALESCE(endAt, holdUntil)` (migration `open_end_hold`, à recopier).

## Réservation sans compte, livraison, alertes (D37 à D39)

- Brouillon en ligne (D56, `src/lib/online-draft.ts`) : dans le navigateur seulement, jamais de donnée personnelle ; un
  chemin repris est vérifié (`/book/<id>` seul).
- Réserver ne demande plus de se connecter (D37) : `createGuestBooking`, en attente jusqu'au lien (`/book/confirm/[id]`,
  jeton `booking-confirm`). Un visiteur n'écrase jamais les données d'un compte existant ; compte de l'équipe refusé.
- Frais de livraison (D38) : `quoteDelivery` (pur) et `src/server/delivery.ts` (IGN). Dans `totalCents`, jamais
  remisés ; tout recalcul du total (`repriceBooking`, offres) les rajoute. Adresse introuvable : acceptée, forfait seul.
- Alertes à l'équipe (D39) : `alertStaff` après une réservation en ligne, `sendSignReminders` par la tâche planifiée.
  Jamais de nom ni de téléphone du client dans une alerte.

## Newsletter des offres

- E-mail commercial : `User.offersOptInAt` n'est rempli que par l'action du client (jamais par défaut,
  jamais par un admin). Tout envoi passe par `announceDiscount` (`src/server/newsletter.ts`) : adresses
  confirmées seulement, lien de désabonnement obligatoire, déclenché par un admin, une fois par remise.
- Copies d'une facture (D71, `sendInvoiceCopies`) : un e-mail par adresse, jamais le lien du contrat (il permet de signer).
- Journal des e-mails (D60) : tout envoi passe par `sendEmail`, qui écrit `EmailLog` (modèle, destinataire, état ;
  jamais sujet, contenu, lien ni code). Nouvel e-mail = modèle de `build()`, avec `bookingId` / `userId` quand on les a.

## Entretien, à-faire et agenda

- `src/lib/maintenance.ts` : alertes de contrôle technique et de révision. `src/lib/agenda.ts` : à-faire du
  tableau de bord ; une tâche est faite quand l'état des lieux existe. Journées coupées à minuit à La Réunion.
- Flux Google Agenda (`/api/calendar/...`) : une adresse secrète, donc **jamais de nom, téléphone ou note**
  dedans, le texte part chez Google. Même texte écrit par l'API (`src/server/google-calendar.ts`, `fleetCalendarEvents`),
  relancée par la séquence `live_version` : ne touche qu'aux événements marqués `locali`.
- Accès de l'équipe à l'agenda (D43, `/admin/calendar`, menu du profil) : un membre demande, seul le propriétaire
  partage ou retire (API ACL de Google, `src/server/calendar-access.ts`). Qui a accès est lu chez Google ; la base ne
  garde que les demandes en attente.
- Paiement : `recordCounterPayment` écrit `Payment` et facture dans la même transaction, à la récupération
  du véhicule. Le montant est lu en base, jamais reçu du navigateur. Parcours complet : `docs/payments.md`.
- « Confirmée » ne veut pas dire payée : la preuve du paiement est la facture. Pas de remise des clés sans
  permis vérifié (bouton « Vérifier » de la réservation, D32 : la seule vérification du permis), caution ni paiement (`checkInspectable`).
- Jeune conducteur : moins de 22 ans **ou** moins de 3 ans de permis. Refusé, sauf si le véhicule a une
  `youngDriverDepositCents`. Toujours passer par `driverLimits` et `driverDepositCents`. À l'agence, l'âge et
  l'ancienneté du permis ne sont qu'un avertissement (`checkDriverEligibility(..., { agency: true })`, `isUnderAge`,
  `isLicenseTooRecent`) ; un permis expiré reste un refus.
- Départ saisi par l'agence : jusqu'à 10 minutes dans le passé (`agencyEarliestStart`). En ligne : le calendrier grise
  les 2 h qui viennent (`earliestPickup`), le serveur refuse un départ à moins d'1 h 30 (`onlineEarliestStart`, `startTooSoon`).
- Véhicule indisponible au récapitulatif de l'agence : la raison est donnée (`vehicleBlockers`, mêmes règles que `freeDuring`).
- Prolongation : `src/lib/extension.ts` (prix) et `src/server/extensions.ts`. Déplacer `endAt` passe par la
  contrainte `Booking_no_overlap` et le verrou du véhicule, comme une réservation.
  Demandée en ligne, acceptée seule seulement dans `maxOnlineRentalDays` et l'horizon (`extensionWithinOnlineLimits`),
  sinon demande que l'agence tranche.
- Après le retour (D53) : le véhicule redevient disponible, sauf si l'agence choisit un état sur l'état des lieux de retour
  (`afterReturn` : En attente, Garage, HS…) ; il reste alors hors service jusqu'à ce que l'agence change son état. Hors service = jamais proposé, pas de remise des clés.
  États du véhicule (D49, `Vehicle.holdReason`, `src/lib/vehicle-state.ts`) : changer `inService` toujours avec `holdReason`
  (contrainte `Vehicle_hold_matches_service`, à recopier si les migrations sont régénérées), via `setVehicleHold`.
- Incidents (D63, `src/lib/incident.ts`, `src/server/incidents.ts`) : accident, panne, vol, déclarés par l'agence sur la
  fiche réservation, clos avec leur issue. Mise hors service par `setVehicleHold`, dans la même transaction ; jamais de frais automatiques.
- Frais de retour (D59, `src/lib/return-charges.ts`, `src/server/return-charges.ts`) : barème du propriétaire (`/admin/return-fees`,
  vide = coupé), proposition seulement, l'agence décide. `BookingCharge` hors `totalCents`, jamais modifié (retiré puis refacturé) ;
  tout calcul du solde ou de la facture rajoute `chargesTotalCents`. Jamais sur un véhicule de courtoisie.
- Assurance : automatique, toute voiture du site est assurée (D32). `Vehicle.insurance*` reste facultatif et
  copié sur le contrat (schéma 5) ; ni alerte ni blocage.
- E-mails coupés (D32) : annulation (sauf réservation de nuit non validée, D62, envoyée par `cancelBooking`), permis refusé, réponse à une demande de remise. Ne pas les remettre sans
  le demander au porteur.
- Suppression d'un compte client par le développeur (`src/server/account-deletion.ts`) : adresse non vérifiée =
  supprimé tout de suite ; vérifiée = e-mail de prévenance puis suppression 48 h après par `/api/cron/bookings`
  (`deletionScheduledAt`), annulable, ou tout de suite après confirmation (`deleteVerifiedAccountNow`, e-mail après coup). Toujours par `deleteUserAccount` (location en cours, frais impayés ou incident ouvert = refus, archives gardées).
- Données de test (D48, `src/server/test-data.ts`, `/developer`) : seul un client, un véhicule ou une réservation marqués
  `isTestData` par le développeur se supprime avec tout (factures comprises) ; une réservation seule laisse client et véhicule. Nouvelle table liée à une réservation, un client ou un véhicule =
  l'ajouter à `deleteBookings` / `purgeTestUser` / `purgeTestVehicle`.
- Export RGPD du client : `src/server/data-export.ts`, `select` explicites. Une nouvelle donnée client s'y ajoute ;
  jamais de secret, d'identifiant interne ni de nom du personnel.
- Disponibilité : `operationalVehicle` (`src/server/appointments.ts`) exclut une voiture sortie et non rendue,
  quelle que soit la date de retour prévue, et une voiture avec un dégât majeur ouvert.
- Signature : `signContract` garde une empreinte du contrat et de ses avenants. Un avenant annule la signature
  pour le document courant, l'ancienne reste en base.
- Signature du client sur un état des lieux (D68, `src/server/inspection-signatures.ts`) : sur place avec l'état des lieux ou
  depuis son compte, jamais bloquante ; un dégât ajouté ensuite en demande une nouvelle. Nouvelle donnée affichée d'un état des
  lieux = l'ajouter à `inspectionDigest`.
- Avenants (`ContractAmendment`, `src/lib/contract-amendment.ts`) : conducteur additionnel, lieux, clause libre,
  numérotés par contrat, jamais modifiés. Changement de véhicule avant la remise des clés (D46,
  `changeBookingVehicle`) : avenant, prix gardé ou au tarif du nouveau véhicule au choix de l'agence ; le prix ne change que par
  l'avenant « nouvelles dates / prix par jour » écrit par `rescheduleBooking` (D36), avant la remise des clés ;
  un nouveau prix par jour demande un motif et remplace les remises (comme D31).
- Changements après coup (D36, `src/lib/booking-change.ts`, `src/server/booking-changes.ts`) : nouvelles dates avant
  la remise des clés, puis seulement la date de retour une fois la voiture partie (D50), retour anticipé (`plannedEndAt`), facture corrigée par avoir + nouvelle facture
  (`reissueInvoice`, `Invoice.voidedAt`). Toute lecture de « la facture » ou de « payé » filtre `voidedAt: null`.
- `suggestDailyRate` n'est qu'une indication : aucun prix ne change sans l'agence.

## Documents numérisés

- **Papiers du véhicule (D35) et bon de commande SAV (D40)** : `DocumentScanner` → `saveScan` (`src/server/scans.ts`), types
  `SUPPLIER_INVOICE` et `VEHICLE_DOCUMENT` (droit Flotte, fiche véhicule) et `SERVICE_ORDER` (droit Réservations, sur la
  réservation, gardé comme une facture), `/api/scans/{id}`.
  Photos du permis et de la pièce d'identité (D41) : `DRIVER_LICENSE`, `IDENTITY_DOCUMENT`, facultatives, droit Réservations,
  sur la réservation, purgées 1 an après la location. Contrat et facture client : jamais scannés (D33).
  La contrainte `ScannedDocument_link_matches_kind` (migrations `scanned_documents`, `vehicle_documents_check`,
  `service_order_scan_check`) :
  la recopier si les migrations sont régénérées. Du permis, on ne garde que le numéro.

## Documents PDF

- PDF (D61, `src/server/pdf/`) : contrat, facture, CGL générés côté serveur, joints aux e-mails par `attachments` (paresseux,
  échec = envoi sans pièce jointe). Le contrat envoyé par e-mail n'a ni permis ni pièce d'identité (`variant: "email"`).
- Modèle des documents (`DocumentTemplate`, `/admin/documents`, droit Juridique) : versionné, version en vigueur à la date du
  document ; clauses et textes du contrat recopiés dans le contrat (schéma 9). Jamais de modification d'un document émis : avoir ou avenant.

## Maintenance et application mobile

- Plus de bandeau « Mettre à jour » (D44) : une page se met à jour quand on la recharge ou
  qu'on suit un lien. Nouvelle version déployée : `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (fixe, au build) garde les
  formulaires déjà ouverts valides. La séquence `live_version` reste : elle relance l'écriture de Google Agenda.
  Nouvelle table affichée dans l'agenda = son déclencheur dans une nouvelle migration (`20261119200000_live_version`).
- Sauvegardes (D58, `deploy/backup.sh`) : rien ne quitte le serveur sans être chiffré par age (clés publiques seules sur
  le serveur) ; `/api/health` ne renvoie jamais de détail. Nouveau volume de données en production = l'ajouter à `backup.sh`.
- Mode maintenance : `SiteSettings.maintenance`, basculé par un compte développeur seulement (`/developer`).
  `src/proxy.ts` remplace alors les pages par `/maintenance` (503), sauf `admin` et la connexion
  (`src/lib/site-maintenance.ts`). Une nouvelle page de connexion s'ajoute à `OPEN_DURING_MAINTENANCE`.
  Application arrêtée : page statique de Caddy (`deploy/maintenance/index.html`).
- Manifeste web (`src/app/manifest.ts`) : icônes générées par `node scripts/generate-icons.mjs`
  depuis `public/brand/app-icon.svg`.

## À ne pas faire

- Modifier `src/generated/`, `.next/`, `next-env.d.ts` (générés).
- Modifier une migration déjà appliquée ; créer une nouvelle migration à la place.
- Commiter `.env` ou un secret. Seul `.env.example` est versionné.
- Ajouter une dépendance sans version exacte (`.npmrc` impose `save-exact`).
- Changer la version de Node à un seul endroit : `.nvmrc`, `engines`, `Dockerfile`
  et `.devcontainer/` doivent rester alignés.

## Repères

- Structure et rôle de chaque fichier : `docs/structure.md`. Démarrage : `README.md`.
- Routes par profil (visiteur, client, admin, API) et liste des fonctionnalités : `docs/routes.md`.
  À mettre à jour à chaque nouvelle page.
- Obligations légales et règles sur les permis de conduire : `docs/legal.md`. **À lire avant
  toute fonctionnalité qui touche aux permis, aux paiements ou aux données clients.**
- Données de test : `prisma/seed.ts` — des véhicules, `admin@example.com` (OWNER) et
  `client@example.com` (CLIENT, 1 réservation), `dev@example.com` (DEVELOPER, `/developer`), mot de passe
  `password123`. Locations dans
  toutes les situations, datées autour du jour du seed : `prisma/seed-scenarios.ts` (`npm run db:reset` pour
  les recaler sur aujourd'hui).
- Environnement Windows : utiliser des scripts Node (`scripts/*.mjs`) plutôt que bash
  pour tout ce qui doit tourner chez tous les développeurs.
