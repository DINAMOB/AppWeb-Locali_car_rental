# Journal des décisions

Chaque décision technique notable : ce qui a été choisi, les alternatives écartées et pourquoi.
On ajoute une ligne, on ne réécrit pas une décision passée : si elle change, une nouvelle entrée
la remplace et le dit. Les décisions qui reviennent au porteur du projet sont en fin de document.

Statuts : **Pris** (appliqué dans le code), **À valider** (appliqué, à confirmer par le porteur),
**En attente** (rien n'est fait tant que le porteur n'a pas tranché).

## Mise en ligne (12 novembre 2026)

### D1. Hébergement : un VPS OVHcloud avec Docker compose — Pris

- **Choix** : un seul VPS en France qui fait tourner le site, PostgreSQL et Caddy
  (`docker-compose.prod.yml`, guide `docs/deploy-ovh.md`).
- **Écartés** :
  - _Hébergement web mutualisé OVHcloud_ : pas de Docker, Node limité, pas de PostgreSQL 18.
  - _OVHcloud Managed Kubernetes / Public Cloud_ : trop lourd pour une agence et un site.
  - _Google Cloud Run_ (envisagé au départ) : le porteur a choisi OVHcloud ; le code reste
    portable (même image, configuration par variables d'environnement).
- **Pourquoi** : coût bas et prévisible, données en France (RGPD), une seule machine à
  comprendre. Limite acceptée : pas de redondance ; une panne du VPS coupe le site le temps de
  le relancer ou de restaurer (§D5).

### D2. HTTPS et proxy : Caddy — Pris

- **Choix** : Caddy devant l'app (`deploy/Caddyfile`), certificats Let's Encrypt automatiques,
  `www` redirigé vers `locali.re`, pas de mise en tampon des réponses (streaming Next).
- **Écartés** : _nginx + certbot_ (deux outils à configurer et à renouveler), _Traefik_
  (configuration par étiquettes Docker, plus difficile à relire).
- **Pourquoi** : trois lignes de configuration, renouvellement sans intervention. La doc Next
  (`self-hosting.md`) demande un proxy devant le serveur et l'absence de tampon : c'est fait.

### D3. Adresse IP des visiteurs derrière le proxy — Pris

- **Choix** : aucun réglage dans Better Auth. Seul Caddy est exposé ; il remplace
  `X-Forwarded-For` par l'IP réelle du visiteur, ce que lisent la limite de tentatives de
  connexion et la signature du contrat.
- **Écarté** : déclarer des proxys de confiance dans Better Auth (`trustedProxies`) : inutile
  avec un seul proxy qui écrase l'en-tête.
- **Condition** : ne jamais publier le port 3000 de l'app ; sinon un visiteur pourrait
  choisir son IP et contourner la limite de tentatives.

### D4. Base de données : PostgreSQL dans Docker sur le VPS — Pris

- **Choix** : conteneur `postgres:18-alpine`, volume `db-data`, sans port exposé.
- **Écarté** : _base managée OVHcloud_ (sauvegardes et mises à jour gérées, mais coût plusieurs
  fois supérieur au VPS et réseau à ouvrir). À reconsidérer si l'activité grandit.
- **Contrepartie** : les sauvegardes sont à notre charge (D5).

### D5. Sauvegardes : trois niveaux — Pris

- **Choix** : `pg_dump` chaque nuit (14 jours sur le VPS, `deploy/backup.sh`), copie hors du
  serveur dans un bucket Object Storage (rclone), instantanés automatiques du VPS.
- **Pourquoi** : une sauvegarde sur le même disque ne protège pas d'une perte du serveur ; les
  contrats et factures doivent être conservés 10 ans.
- **À faire une fois** : tester une restauration avant le lancement (guide §7).

### D6. Migrations et premier admin : une étape `tools` dans le Dockerfile — Pris

- **Choix** : une image `tools` (outils complets : Prisma, tsx) lancée à la demande :
  `prisma migrate deploy` avant chaque mise à jour, `npm run make-admin` pour le premier admin
  (`scripts/make-admin.ts`, inscrit au journal d'audit).
- **Écartés** :
  - _Migrer au démarrage de l'app_ : deux démarrages simultanés migreraient en même temps, et
    une migration ratée empêcherait le site de redémarrer.
  - _Ajouter Prisma à l'image du site_ : image plus lourde et plus exposée, pour une commande
    lancée quelques fois par an.
  - _Créer l'admin en SQL à la main_ : pas de trace dans le journal d'audit, risque d'erreur.

### D7. E-mails : boîte OVHcloud du domaine, en SMTP — À valider

- **Choix** : `ssl0.ovh.net:465` avec `no-reply@locali.re`, SPF, DKIM et DMARC dans le DNS.
  **Remplacé (P6)** : le domaine est déjà sur Google Workspace, l'envoi passe par `smtp.gmail.com:465`.
- **Écarté pour l'instant** : _service transactionnel_ (Brevo, recommandé par `docs/email.md`) :
  meilleure délivrabilité et suivi, mais un fournisseur et un contrat de traitement de plus.
- **Pourquoi** : le volume d'une agence (quelques dizaines d'e-mails par jour) tient dans une
  boîte mail ; un seul fournisseur. Passer à Brevo = changer 4 variables, sans code.

### D8. Photos : Object Storage OVHcloud — Pris

- **Choix** : bucket privé en France, via l'API S3 déjà utilisée par l'app.
- **Écarté** : _Scaleway_ (cité par `docs/storage.md`) : équivalent, mais un fournisseur de plus.

## Interface (12 novembre 2026)

### D9. Skills de design — Pris

- **Installés** (guides seulement, sans hook ni script) : `frontend-design` (Anthropic),
  `web-design-guidelines` (Vercel, règles figées en local avec une note pour la typographie
  française), `fixing-accessibility` et `fixing-motion-performance` (ibelick, MIT).
- **Écartés** : _Taste Skill_ (lance un script Node + Chrome à chaque réponse ; ses règles
  interdisent d'afficher RCS et TVA, que les mentions légales exigent), _impeccable_ (agents,
  hooks, scripts), _baseline-ui_ (impose `clsx`, `tailwind-merge`, `motion`).

### D10. Confirmer avant toute action irréversible, avec la boîte native du navigateur — Pris

- **Choix** : `window.confirm` avec une question qui répète ce qui va se passer (montant,
  moyen de paiement) : encaissement, retenue de caution, signature de l'agence, acceptation d'une
  prolongation ou d'une remise, désactivation d'une remise, remise en service, retour du véhicule.
- **Écartés** : _fenêtre de dialogue maison_ (focus, Échap, lecteurs d'écran à gérer à la main,
  ou une dépendance) ; _annulation possible pendant quelques secondes_ (une facture émise ne
  s'annule pas).
- **Pourquoi** : accessible d'office, fonctionne au clavier et sur téléphone, aucun code de plus.

### D11. Texte blanc sur le rouge des suppressions : nouveau jeton `danger-foreground` — Pris

- Le bouton « Supprimer définitivement » avait un texte encre sur rouge (2:1, illisible). Un jeton
  dédié (blanc en clair, encre en sombre) plutôt qu'une couleur en dur, comme le veut la charte.

### D12. Tableaux du back-office sur téléphone : colonnes secondaires masquées — Pris

- **Choix** : `DataTable` accepte des colonnes numériques (alignées à droite, chiffres
  tabulaires), masquées sous une largeur, ou nommées pour les seuls lecteurs d'écran (actions).
- **Écarté** : _une carte par ligne sur téléphone pour tous les tableaux_ : deux affichages à
  maintenir par liste. Réservé à la page des permis, où le formulaire de refus a besoin de
  la largeur.

### D13. Typographie française dans `fr.json` — Pris

- Espace fine insécable (U+202F) avant `? ! ;` et dans les guillemets, insécable (U+00A0) avant
  `:` et `%`. Appliquée par un script sur tout le fichier ; les deux-points des libellés
  construits dans le code passent par un message (`fieldLabel`), pour que l'anglais n'ait pas
  d'espace.

### D14. Contrat : la signature après le texte — Pris

- Le formulaire « J'ai lu le contrat… » était au-dessus du contrat. Il est désormais après les
  conditions générales ; un lien en haut y mène. L'état des signatures reste en haut.

### D15. Ce qui n'a pas été corrigé dans ce lot — Pris

- Erreurs des longs formulaires (véhicule, permis, état des lieux) reliées à leur champ : demande
  que chaque action renvoie le nom du champ fautif, à faire avec la refonte des formulaires.
- Phrase d'offre de la fiche véhicule construite en quatre morceaux (à refaire en un seul message
  ICU), titres d'onglet des pages admin, pagination des réservations et factures.
- Refonte visuelle (police de titres, photo du hero, étiquettes en capitales) : attend P8.

### D18. Dates proposées par défaut sur l'accueil — Pris (demande du porteur)

- **Choix** : départ dans **2 heures**, arrondi au quart d'heure suivant, retour le lendemain à la
  même heure (un jour facturé) ; les jours passés sont grisés dans le calendrier
  (`defaultSearchPeriod`, `src/lib/rental-search.ts`).
- **Pas sur la liste des voitures ni sur la fiche véhicule** : sans dates, on y parcourt toute la
  flotte, et le prix de la fiche se calcule à partir des dates de l'adresse ; des dates
  pré-remplies sans prix affiché tromperaient le visiteur.
- **Liste des heures** illisible en mode sombre sous Windows (texte clair sur liste blanche) :
  fond et couleur des `option` fixés par les jetons dans `globals.css`.

### D19. Sélecteur de date et d'heure fait maison — Pris (demande du porteur)

- **Choix** : `DateTimeField` (`src/components/date-time-field.tsx`) : un bouton ouvre un panneau
  avec le mois et les créneaux de 15 minutes, aux couleurs de la charte, en clair et en sombre ;
  sur téléphone, un panneau en bas d'écran. Jours passés barrés, heures d'aujourd'hui avant
  le délai de 2 h désactivées, retour décalé au lendemain du départ si besoin. Clavier : flèches,
  Début/Fin, Page préc./suiv., Échap. Les valeurs partent dans des champs cachés aux mêmes noms :
  serveur et simulation de prix inchangés ; sans JavaScript, les champs natifs reprennent la main.
- **Écartés** :
  - _Calendrier natif du navigateur_ : aspect différent par navigateur, liste des heures
    illisible en mode sombre sous Windows, jugé laid par le porteur.
  - _Bibliothèque (react-day-picker…)_ : une dépendance de plus à suivre et à habiller pour un
    seul composant ; le besoin (un mois, des créneaux fixes) reste petit.

### D20. La réservation d'un visiteur sans compte survit à l'inscription — Pris (bug signalé)

- **Cause** : la page de réservation envoyait bien vers la connexion avec `?next=` (véhicule et
  dates), mais le lien « Créer mon compte » de cette page le perdait : après l'inscription, le
  visiteur arrivait sur son espace, sans sa réservation.
- **Correction** : le lien entre connexion et inscription garde `next` ; un message rassure le
  visiteur (« votre véhicule et vos dates sont gardés »). Vérifié de bout en bout dans Edge.
- **Écarté** : _réserver sans compte_ (commande invitée) : le permis vérifié, la caution, le contrat
  signé et l'espace client en dépendent ; c'est le compte qui les relie.

### D21. Carte de l'agence : OpenStreetMap en cadre, et liens d'itinéraire — Pris

- **Choix** : section « Où récupérer votre voiture » sur l'accueil (adresse, carte, liens Google
  Maps, Waze et carte en grand) ; adresse et liens seuls sur la page de commande et la page de la
  réservation. Données : `src/lib/agency.ts` (adresse et coordonnées, vides tant que l'agence ne
  les a pas données : adresse « à compléter » en rouge, pas de carte).
- **Écartés** : _Google Maps intégré_ (clé d'API, cookies, consentement à recueillir) ;
  _carte dessinée par le site_ (bibliothèque et fournisseur de tuiles à gérer).
- **Conséquences** : la politique de sécurité autorise les cadres d'`openstreetmap.org` seulement ;
  la politique de confidentialité dit que l'IP du visiteur part chez OpenStreetMap (sans cookie).

### D22. Navigateurs : Safari 15.4 et plus (iPhone en iOS 15) — Pris (bug signalé, 26/11/2026)

- **Constat** : un client sur Safari n'a pas pu utiliser le site. Par défaut, Next 16 compile pour
  Safari 16.4 : les fichiers servis contenaient des blocs `static { … }` dans les classes (code de
  `next-intl` et du routeur Next). Un Safari plus ancien refuse le fichier entier : la page
  s'affiche, mais rien ne répond (boutons, connexion, réservation). Les iPhone 6s, 7 et SE
  (1re génération) restent bloqués en iOS 15.
- **Choix** : `browserslist` dans `package.json` cible Safari et iOS 15.4. Le JavaScript est
  recompilé pour eux ; le CSS de Tailwind 4 prévoit déjà ses replis (`@property`, `color-mix`).
- **Plancher** : 15.4, car Tailwind 4 range tout dans des `@layer`, ignorés avant cette version
  (page sans mise en forme). Un iPhone en iOS 15 a reçu la 15.8.
- **Vérifier** : `npx es-check es2021` sur `.next/static/chunks/*.js` ne doit signaler que des
  champs de classe (`x;`, `static #x=`), lus depuis Safari 15.

### D23. Réserver en ligne demande une adresse e-mail confirmée — Pris (porteur, 26/11/2026)

- **Constat (audit)** : l'inscription est libre et chaque compte peut garder 3 réservations en
  attente, sans limite de date. Une dizaine d'adresses jetables suffisaient à rendre la flotte
  indisponible.
- **Choix** : `createBookingAction` refuse tant que `emailVerified` est faux. La page de réservation
  affiche alors le message et le bouton « Renvoyer l'e-mail de confirmation ».
- **Non concernés** : la réservation sans compte (elle se confirme déjà par le lien reçu, sinon elle
  expire au bout d'1 h) et la réservation prise par l'agence (`/admin/bookings/new`, qui appelle
  `createBooking` directement). Google donne une adresse déjà confirmée.

### D24. Une voiture louée n'est proposée pour aucune date — Pris (porteur, 26/11/2026)

- **Question (audit)** : `operationalVehicle` retire de la vente une voiture sortie et non rendue, ou
  avec un dégât majeur ouvert, même pour une date lointaine.
- **Choix** : on garde cette règle. Pas de réservation future sur une voiture tant qu'elle n'est pas
  revenue et remise en service.

### D25. Clé d'accès sans code PIN : pas de règle supplémentaire — Pris (porteur, 26/11/2026)

- **Question (audit)** : une passkey compte comme double authentification pour l'admin, même si la
  clé (USB, sans PIN) ne vérifie pas la personne.
- **Choix** : rien à prévoir. Les passkeys de téléphone (Face ID, empreinte) vérifient toujours la
  personne.

### D26. Numériser les documents papier au comptoir, sans IA — Pris (porteur, 26/11/2026)

- **Besoin** : garder une copie numérique du permis, des contrats signés sur papier, des factures
  papier des clients et des factures fournisseurs (garage, pièces, carburant, assurance).
- **Choix** : photo au téléphone, l'agent place les 4 coins de la feuille, la page est redressée et
  nettoyée, les pages forment un PDF, tout dans le navigateur (`DocumentScanner`,
  `src/lib/document-scan.ts`). Stockage privé `scans/`, un droit par type (`SCAN_PERMISSION`).
- **Écartés** : _lecture par une IA_ (Claude, Mistral, Mindee) : le besoin est de garder le document,
  pas d'en extraire les champs ; pas de sous-traitant ni d'AIPD de plus. _Recadrage automatique_
  (OpenCV, ~8 Mo à charger) : l'agent place les coins en quelques secondes.
- **Permis (P2 tranché)** : copie gardée jusqu'à la vérification seulement, effacée quand le permis
  est validé ou refusé, purge de rattrapage à 7 jours (`RETENTION.licenseScanDays`).
- **Durées** : contrat signé avec les contrats (10 ans après la location), factures avec les
  factures (10 ans), comptées depuis le scan.

### D27. Textes des e-mails modifiables par l'agence, avec aperçu — Pris (porteur, 26/11/2026)

- **Besoin** : l'agence change le texte des e-mails automatiques et voit ce que reçoit le client.
- **Choix** : `/admin/emails`, une page par e-mail et par langue. Chaque texte (objet, titre,
  paragraphes…) peut être modifié ; une ligne `EmailText` remplace la clé de `messages/*.json`.
  L'aperçu et l'e-mail de test passent par les vrais modèles, avec des données fictives et le texte
  en cours de saisie (`withDraftEmailTexts`), sans rien enregistrer.
- **Garde-fous** : seules les valeurs que l'e-mail fournit (`{name}`, `{reference}`…) ; texte vérifié
  par le traducteur ; HTML toujours échappé (pas de mise en forme libre, pas de lien ajouté) ; droit
  Documents juridiques, car l'e-mail de commande porte des mentions obligatoires (L221-13).
- **Écartés** : _éditeur HTML libre_ (risque d'hameçonnage et de casse dans les messageries) ;
  _modifier les fichiers JSON depuis le site_ (perdus au déploiement suivant).

### D28. Saisir les locations sur contrat papier et les clients sans e-mail — Pris (porteur, 26/11/2026)

- **Besoin** : reprendre dans le site les locations signées sur papier, déjà commencées ou
  terminées, y compris pour des clients qui n'ont pas d'adresse e-mail.
- **Choix** : case « Location sur contrat papier » sur `/admin/bookings/new`. Départ passé accepté
  (un an au plus) ; même `createBooking` que le reste (verrou du véhicule, contrainte de
  chevauchement, contrat figé, prix du site). La réservation est confirmée, caution prise sur place,
  avec l'état des lieux de départ recopié du papier et daté du départ. Location déjà rendue : retour
  daté du retour, réservation terminée, sans remettre la voiture hors service. Aucun e-mail.
- **Client sans e-mail** : une fiche sans compte en ligne, adresse factice en `.invalid` (comme les
  comptes archivés) ; `sendEmail` n'y envoie jamais rien. On le retrouve par nom ou téléphone.
- **Écartés** (non demandés) : prix libre repris du papier, e-mail facultatif pour une réservation
  à venir.

Complément (porteur, 10/12/2026) : une location « Déjà en cours » n'exige **aucune donnée du conducteur** (téléphone,
naissance, adresse, permis) : elle a été vérifiée sur le papier. Le nom du client suffit ; la fiche conducteur reste
proposée, fermée, et ce qui y est rempli est recopié sur la réservation. Ni âge ni ancienneté du permis contrôlés.

Véhicule et dates seulement (porteur, 24/12/2026) : une location déjà en cours sert seulement à enregistrer quel véhicule est sorti. Le formulaire ne demande que le véhicule, le départ et le retour (`createPaperRentalAction`, sans étapes) : ni client à chercher (toutes ces locations vont sur une fiche commune sans e-mail ni connexion, `paperRentalsClient`), ni fiche conducteur, ni relevés (kilométrage et carburant nuls, « Non relevé » ; jamais de frais de carburant proposés sans relevé), ni case des CGL (signées sur papier), ni prix affiché (le barème s'applique, `createBooking` ne compare pas). Rien n'est ensuite signalé « à compléter » : `isPaperRental` la reconnaît à sa saisie après le départ (plus de 10 minutes, la marge de l'agence).

### D29. Double authentification facultative pour un admin, sur décision du développeur — Pris (porteur, 26/11/2026)

- **Besoin** : dispenser un membre de l'équipe de la double authentification imposée en production.
- **Choix** : `User.twoFactorOptional`, posé ou retiré par le développeur seul (« Gérer le compte »
  d'un membre, `/admin/users`). Champ de session en `input: false` : personne ne peut se l'attribuer
  par l'API. Chaque changement va au journal d'audit (`user.twoFactorOptional`) et un badge
  « Double authentification facultative » reste visible de toute l'équipe tant que le compte ne l'a
  pas activée.
- **Risque accepté** : ce compte ouvre l'administration avec son seul mot de passe. À réserver à un
  cas précis et à retirer dès qu'il n'a plus lieu d'être.

### D30. Tutoriel : visites guidées sur les vrais écrans, sans rien modifier — Pris (porteur, 26/11/2026)

- **Besoin** : former un administrateur aux cas réels (journée au comptoir, réservations, incidents,
  gestion).
- **Choix** : `/admin/tutorial` lance une visite ; une bulle désigne la partie de l'écran concernée et
  dit quoi faire et pourquoi. Quand l'étape porte sur « une réservation » ou « un véhicule », la
  personne ouvre celle de son choix et la visite continue. Étapes filtrées selon les droits.
- **Garde-fou** : la visite ne clique, ne tape et n'enregistre rien ; c'est la personne qui agit.
- **Écarté** : _simulation avec données fictives sur le site réel_ (factures numérotées, e-mails,
  planning bloqué) ; _site de formation séparé_ (non retenu pour l'instant).

### D31. Remises par jour de départ, prix par jour convenu à l'agence — Pris (porteur, 26/11/2026)

- **Besoin** : des remises sur des dates précises (jours fériés…), sur certains jours de la semaine
  (départs du week-end), « jusqu'à N jours » ; un prix négocié pour une réservation au comptoir ; changer
  vite le tarif d'une voiture.
- **Choix** : `Discount.days` (jours de l'agence, 60 au plus) et `Discount.weekdays` (ISO 1 à 7,
  contrainte `Discount_weekdays_iso`), lus par `bestDiscount` au jour de départ à La Réunion ; une liste
  vide ne limite rien. Sur `/admin/bookings/new`, le prix se calcule dès que véhicule et dates sont choisis
  (plus de bouton) ; un **prix par jour** propre à la réservation (`src/lib/agency-rate.ts`) exige un motif,
  gardé sur `Booking.dailyRateNote` (équipe et export RGPD), journalisé sans le motif. Le tarif du véhicule ne
  change pas. Sur la fiche véhicule, « Modifier le tarif » (droit Flotte) vaut pour les réservations à venir.
- **Garde-fou** : un prix convenu remplace le tarif **et** les remises (pas de cumul) ; seul `createBooking`
  le calcule, avec `quoteRental`, et seulement pour une réservation de l'agence.
- **Écarté** : _modifier le tarif du véhicule pour une seule réservation_ (toucherait les autres clients).

### D32. Tout au comptoir : réservation confirmée d'office, permis vu, assurance automatique — Pris (porteur, 26/11/2026)

- **Besoin** : presque tout se fait au comptoir ; chaque clic et chaque e-mail en trop ralentit l'agence.
- **Choix** :
  - Réservation créée **confirmée**, caution `ON_SITE` (en ligne et à l'agence). Réservation sans compte :
    en attente jusqu'à son lien, puis confirmée. Non-présentation : annulation à la main (motif `noShow`).
  - **Permis** : bouton « Vérifier » dans la réservation (affiche OK, sans confirmation ; aussi pour les locations papier, plus de case) (droit Réservations, journalisé
    `license.verify`, scan effacé). La page Vérifications sort du menu (encore ouverte depuis une fiche client).
    On ne garde que le numéro.
  - **Assurance** automatique : plus d'alerte ni de blocage de la remise des clés ; champs facultatifs pour le
    contrat.
  - **E-mails gardés** : confirmation, rappel de la veille, facture, contrat à signer, et ceux du compte.
    **Coupés** : annulation, permis refusé, réponse à une demande de remise.
- **Conséquence** : un client n'est plus prévenu par écrit d'une annulation ; l'agence le fait elle-même.
- **Écarté** : _annulation automatique d'une réservation confirmée sans état des lieux 1 h après le départ_ (une
  saisie en retard annulerait une location en cours).

### D33. Plus de documents numérisés — Pris (porteur, 26/11/2026)

- **Besoin** : le scan (D26) ajoute des étapes au comptoir sans servir ; les papiers restent au classeur.
- **Choix** : tout le système de scan est retiré (fiche réservation, véhicule, vérification du permis, route
  `/api/scans`). Les scans déjà enregistrés sont effacés par la purge nocturne (fichiers puis lignes). La table
  `ScannedDocument` reste le temps de cette purge, une migration la retirera ensuite. Le permis : numéro seulement.
- **Remplace** : D26.

### D34. SAV Citroën : véhicule de courtoisie payé par le concessionnaire, signature par lien — Pris (porteur, 26/11/2026)

- **Besoin** : Citroën envoie ses clients en atelier ; Locali leur prête une voiture. Le client final signe le
  contrat, Citroën reçoit la facture avec son bon de commande.
- **Choix** :
  - Un seul partenaire (`ServicePartner`, `/admin/partner`, droit Paiements) : raison sociale, adresse, TVA,
    e-mail de facturation, **tarif SAV par jour** (le même pour toutes les voitures).
  - `/admin/bookings/new`, case « Véhicule de courtoisie SAV » : prix au tarif SAV, sans remise ni caution,
    n° de bon de commande obligatoire (`Booking.billedToPartner`, `serviceOrderNumber`, contrainte
    `Booking_partner_has_order_number`). Le tarif est lu en base par `createBooking`, jamais reçu du navigateur.
  - Facture au nom du partenaire émise à la création (schéma 4 : `order`, pas de ligne de paiement, « à régler
    à réception ») ; prolongation facturée de même. **E-mail n°2** au partenaire avec un lien signé vers la facture
    (`/documents/invoice/{id}?t=`).
  - Pas de compte pour le client final. **E-mail n°1** : quand l'agence signe le contrat (signature en haut de la
    page), le client reçoit « contrat à signer », bouton en haut, lien signé `/sign/{id}?t=` (toute réservation
    dont le client a une vraie adresse, pas seulement le SAV).
- **Garde-fou** : liens HMAC par objet et par usage (`src/lib/document-token.ts`) ; mauvais lien = 404 ; la
  signature reste liée à l'empreinte du contrat affiché.
- **Écarté** : _compte client pour le SAV_ ; _plusieurs garages_ (un seul pour l'instant).

Véhicule de courtoisie (porteur, 11/12/2026) : à `/admin/bookings/new`, le lieu de départ est prérempli avec l'adresse
du partenaire (`ServicePartner.address`, `/admin/partner`), l'agence peut le changer ou le vider ; les frais de livraison
valent 0 € par défaut (D38), l'agence peut en saisir ou vider le champ pour retrouver le calcul habituel.

N° d'ordre de réparation (porteur, 18/12/2026) : troisième case du bon de commande (D40), facultative
(`Booking.partnerRepairOrder`, migration `sav_repair_order`). Elle ne confirme rien : numéro et immatriculation
décident toujours de l'attente. Recopiée sur la facture du partenaire (`order.repairOrder`, absente des anciennes)
et dans son e-mail ; effacée avec les textes du client à l'archivage (`retention.ts`).
Obligatoire (porteur, 18/12/2026) : sans elle, comme sans numéro ni immatriculation, la réservation reste en attente
(`createBooking`) et la validation du bon la demande (`repairOrderRequired`). Contrôle applicatif seulement : les
prêts déjà confirmés sans ce numéro restent valides (pas de contrainte en base).
Lue sur la photo du bon (porteur, 19/12/2026) : après « Ordre de réparation » ou « OR », comme le numéro après « Bon de
commande », « BC » ou « Dossier » (`findOrderDetails`) ; une proposition que l'agence vérifie.

### D35. Fin de la liste du porteur : scan des papiers du véhicule, permis en un clic, parcours agence — Pris (porteur, 27/11/2026)

- **Scan** : gardé pour les seuls papiers du véhicule (factures fournisseurs et nouveau type `VEHICLE_DOCUMENT` :
  carte grise, PV de contrôle technique, assurance), sur la fiche véhicule. Les anciens types restent purgés.
- **Permis** : un bouton « Vérifier » sur la réservation, sans question ; l'étape passe à « OK ». Plus de case
  ailleurs (état des lieux, location papier).
- **Réservation agence** : bouton « + » flottant sur toutes les pages de l'admin ; lieux de livraison et de
  récupération saisis à la création (figés dans le contrat, `createContract(…, places)`) ; après « Créer », la fiche
  de la réservation (le récapitulatif a été retiré, D42) ; « Contrat signé » est la dernière
  étape avant la remise des clés ; « Ajouter un conducteur » sur la réservation (avenant).
- **Adresse** : suggestions de la Base Adresse Nationale (IGN, `/api/address`, ouverte aux visiteurs depuis la réservation sans compte) dans la
  fiche conducteur ; adresse inconnue signalée, jamais refusée. Seule l'adresse tapée part chez l'IGN.
  Code postal et ville : communes de geo.api.gouv.fr (`/api/address/communes`), saisie partielle acceptée
  (« 974 », « Le Tam »), communes de La Réunion en premier ; choisir l'un remplit l'autre.
- **Facture** : envoyée au client après l'encaissement, avec le lien vers son contrat (liens signés, sans compte).

### D36. Retours du porteur : dates, retour anticipé, facture corrigée, kilométrage, plan des dégâts — Pris (porteur, 27/11/2026)

- **Modifier les dates** (erreur du client, vol décalé) : sur la réservation, tant que les clés ne sont pas remises et
  sans prolongation. Prix recalculé au tarif et au pourcentage de remise convenus (`repriceBooking`), même verrou et
  même contrainte qu'une réservation ; un avenant « nouvelles dates » est ajouté au contrat (le client signe de
  nouveau) ; facture déjà émise (SAV) corrigée dans la foulée.
- **Retour anticipé** : l'état des lieux de retour avant la fin prévue termine la location à l'instant du retour
  (`endAt`), la fin prévue est gardée (`plannedEndAt`). Le prix ne change que si l'agence coche « Recalculer »
  (jours réellement utilisés, sans prolongation), et la facture est alors corrigée.
- **Corriger / annuler une facture** : une facture émise ne se modifie jamais. « Corriger la facture » émet un avoir
  puis une nouvelle facture d'après la réservation actuelle (`reissueInvoice`). La facture annulée porte `voidedAt` ;
  l'index `Invoice_main_per_booking` ne vise que la facture en cours. L'écart avec ce qui a été encaissé est affiché
  (reste à encaisser / à rembourser), l'argent se règle au comptoir. Annuler sans remplacer = annuler la réservation.
- **Kilométrage** : un retour inférieur au départ n'est plus bloquant : l'agence confirme que le relevé du départ était
  faux. Ce relevé reste tel quel, marqué `mileageWrong`, et ne compte plus pour l'entretien.
- **Plan des dégâts** : vue du dessus, flancs dépliés ; chaque dégât garde sa partie (`CarPart`) et le point touché.
- **Énergie** : « Hybride » ajouté.

### D37. Réserver sans se connecter, compte facultatif — Pris (porteur, 29/11/2026)

- Sur le modèle des grands loueurs : la réservation en ligne ne demande plus de se connecter, même si l'adresse a
  déjà un compte client. La case « Créer mon compte client » est facultative.
- Toujours **en attente** jusqu'au clic sur le lien reçu par e-mail (`guestBookingExpiry`) : il faut prouver
  l'adresse avant que la réservation compte. Avec compte : lien « choisir mon mot de passe » (comme avant). Sans
  compte, ou compte existant : lien `booking-confirm` (`documentToken`) vers `/book/confirm/[id]`, où un bouton
  confirme (ouvrir le lien ne confirme rien : les antivirus de messagerie ouvrent les liens).
- Un visiteur n'écrit jamais dans un compte existant : les informations de conducteur qu'il tape sont figées sur la
  réservation seulement (`terms.driver`), le profil ne change pas. Compte jamais confirmé mais avec un mot de passe :
  refusé (« connectez-vous »), car celui qui a choisi ce mot de passe n'est peut-être pas le titulaire de l'adresse ;
  le clic sur le lien ne confirme l'adresse que d'un compte sans mot de passe. Adresse d'un compte de l'équipe : refusée.
- L'équipe n'est prévenue qu'au clic sur le lien (adresse prouvée), jamais pour une réservation encore en attente.
- Champs facultatifs à la réservation : **n° de vol** (`Booking.flightNumber`) et **remarques**
  (`Booking.customerNote`), affichés sur la fiche réservation et dans l'export RGPD.
- **Année du véhicule** masquable sur le site (`Vehicle.showYear`) ; l'équipe et le contrat la gardent.

### D38. Prix de livraison à la distance — Pris (porteur, 29/11/2026)

- Livraison et reprise par l'agence : kilomètres de route **aller-retour** depuis l'agence × prix au km (indemnités
  kilométriques) + **forfait par trajet** (`quoteDelivery`). Prix réglés dans `/admin/delivery` (droit Paiements).
- Distance : API de géocodage et d'itinéraire de l'IGN (Géoplateforme, gratuite, sans clé ; seule l'adresse part).
  Adresse introuvable : **acceptée**, marquée « non vérifiable par l'API » (`deliveryUnverified`), seul le forfait
  compte et l'agence ajuste le montant.
- L'agence peut taper un autre montant. Les frais sont dans `totalCents`, jamais remisés, gardés tels quels quand
  les dates changent (`repriceBooking`), et figés sur le contrat (schéma 7) et la facture (ligne DELIVERY, schéma 5).
- **Tarif de nuit** (porteur, 24/12/2026) : un trajet entre 19 h et 7 h, heure de l'agence (livraison au départ, reprise
  au retour ; mêmes heures que D62), est compté aux prix de nuit, réglés à part dans `/admin/delivery`. Une fin inconnue
  (SAV) compte de jour.

### D39. Alertes à l'équipe : nouvelle réservation, contrat à signer — Pris (porteur, 29/11/2026)

- Destinataires : le propriétaire et les admins qui ont le droit Réservations. Par **e-mail** toujours, et en
  **notification sur le téléphone** (Web Push, `web-push`) là où la personne a cliqué « Activer les alertes » sur
  le tableau de bord. Sur iPhone, le site doit être ajouté à l'écran d'accueil.
- Quand : à chaque réservation en ligne (`alertStaff`), puis un **rappel** unique si le contrat n'est pas signé par
  les deux parties deux heures après la réservation, avant le départ (`sendSignReminders`, tâche
  `/api/cron/bookings`).
- Contenu : référence, véhicule et dates seulement, jamais le nom ni le téléphone du client.
- Clés VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) : sans elles, les alertes partent par e-mail seulement.

### D42. Réunion du 4 décembre 2026 — Pris (porteur, 04/12/2026)

- **SAV sans date de fin** : une location SAV peut partir sans retour connu (`Booking.endAt` nul, contrainte
  `Booking_open_end_sav`, migration `sav_open_end`). Le véhicule reste bloqué jusqu'à sa réception
  (`tstzrange(startAt, NULL)` est sans fin) ; la réception fixe la fin, compte les jours au tarif du partenaire et
  émet la facture. Dans le code, une fin nulle vaut « jamais finie » (`src/lib/open-end.ts`) : un filtre Prisma
  `endAt > x` laisse les fins nulles de côté, passer par `endsAfter` / `endedBefore`.
- **Envoi au partenaire** : à la réception seulement, un lien unique ouvre la facture, le contrat signé et le bon de
  commande scanné (jeton `partner-order`). La facture porte l'immatriculation du véhicule du client.
- **Plus de récapitulatif** après la création par l'agence : signée pour l'agence, la réservation part au client
  (lien « contrat à signer ») et la fiche de la réservation s'ouvre (signature sur place, photos des papiers).
- **Prénom et nom** saisis à part (inscription, réservation sans compte, nouveau client), gardés en un seul nom.
- **Réservation sans compte** : 20 minutes pour cliquer sur le lien (au lieu d'une heure).
- **Connexion** : 50 essais par adresse IP, puis 5 minutes d'attente (Better Auth, production).
- **Données en direct** : le bandeau « Mettre à jour » ne s'affiche plus que dans l'admin (puis retiré partout, D44).
- **Indisponibilité à venir** : type de rendez-vous « Indisponible », lien « Bloquer des dates » sur le planning.
- **Pas de WhatsApp** pour le contrat : e-mail ou signature sur place.
- **Couleurs** (« Halloween » jugé trop marqué) : palette sobre, gris froids (brume, argent), orange en aplat, plus
  de mangue ni de dégradé. Back-office : vert disponible / sorti, bleu confirmé, ambre en attente, rouge à traiter
  (jetons `success`, `info`, `warning`, `danger`, `docs/charte-graphique.md`).
- **Admin sur téléphone** : menu en haut à gauche (tiroir), plus de barre en bas ; chiffres du parc en trois
  colonnes compactes dès le haut de l'écran.

## Organisation du travail (12 novembre 2026)

### D16. Une branche par lot — Pris

- `feat/back-office-and-online-booking` (PR #1), puis `feat/insurance-data-export`, puis
  `feat/ovh-deploy-and-ui-fixes`, chacune partant de la précédente, pour ne pas grossir la PR #1
  en cours de relecture.

### D17. Deux sessions Claude sur le même dossier — Pris

- Une seule session modifie les fichiers à la fois : l'autre s'arrête et passe la main
  (l'assurance a été terminée par l'autre session). Deux serveurs de dev ne peuvent pas partager
  le même dossier `.next`.

## Décisions du porteur

Rien n'est codé tant qu'elles ne sont pas tranchées. Ma recommandation est indiquée, pas appliquée.

| #   | Question                                                             | Recommandation                                                                                                            | Statut     |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| P1  | Annulation par le client : délais, remboursement                     | Gratuite jusqu'à 48 h avant le départ, ensuite le premier jour retenu ; à valider avec le juriste                         | En attente |
| P2  | Garder un scan du permis ?                                           | Scan gardé jusqu'à la vérification, puis effacé (D26)                                                                     | Tranché    |
| P3  | Paiement de la location en ligne ?                                   | Pas au lancement : caution en ligne, paiement au comptoir (déjà codé)                                                     | En attente |
| P4  | E-mail de contact RGPD                                               | `contact@locali.re` (politique de confidentialité, 19/11/2026)                                                            | Tranché    |
| P5  | Informations de la société (`legal-info.ts`)                         | À remplir depuis le Kbis : **bloquant avant la première vraie commande**                                                  | En attente |
| P6  | Fournisseur e-mail                                                   | Boîte OVHcloud au lancement (D7), Brevo si le volume grandit                                                              | À valider  |
| P7  | Heures d'ouverture, catégories de la flotte, coordonnées de l'agence | Les fournir : elles alimentent la recherche, les filtres et le pied de page                                               | En attente |
| P8  | Police de titres, logo pour fond sombre                              | Une police de titres distincte de Poppins ; logo en SVG                                                                   | En attente |
| P9  | Lien entre la facturation et la banque (Qonto)                       | Aucun lien automatique : export CSV mensuel de `/admin/invoices` vers le comptable, virements Stripe rapprochés à la main | Décidé     |

P6 : le domaine utilise déjà **Google Workspace** (MX `smtp.google.com`) ; l'envoi passe par
`smtp.gmail.com` avec un mot de passe d'application (`docs/deploy-checklist.md`).

P9 : Locali reste le seul à numéroter les factures (numérotation unique et continue) ; Qonto ou
l'outil du comptable les reçoit comme justificatifs, il n'en émet pas. Chaque mois, l'agence
exporte le CSV de la période (`/admin/invoices`) et l'envoie au comptable. Les versements Stripe
arrivent groupés sur le compte : ils se rapprochent avec le relevé de versements Stripe. Une
connexion à l'API Qonto (joindre la facture à l'opération) reste possible plus tard.

### D43. Planning dans l'agenda Google de l'équipe — Pris (porteur, 04/12/2026)

Un membre de l'équipe demande l'accès depuis le menu du profil (« Planning dans mon agenda », `/admin/calendar`)
avec son adresse Google ; le propriétaire accepte (lecture, ou lecture et ajout), refuse, retire un accès ou
ajoute une personne. Le partage passe par l'API de Google (ACL) : le compte de service doit avoir le droit
« Apporter des modifications et gérer le partage ». Qui a accès est lu chez Google ; la base ne garde que les
demandes en attente.

### D44. Plus de bandeau « Mettre à jour » — Pris (porteur, 04/12/2026)

Le bandeau est retiré partout, admin compris (il remplace la règle de D42). Une page se met à jour quand on la
recharge ou qu'on suit un lien. La séquence `live_version` reste : elle relance l'écriture de Google Agenda.

### D45. Tout le front en « Plein phare », palette sobre — Pris (04/12/2026)

Le site, l'espace client et le back-office reprennent la structure de la branche `UX` (« Plein phare » :
photo et panneau de recherche, titres en capitales condensées, cartes arrondies, back-office façon application
avec menu latéral repliable) **dans la palette sobre de D42** : pas de mangue, de crème ni de dégradé, orange en
aplat pour les actions et les accents seulement. D'où deux écarts avec `UX` : le bandeau du titre de l'accueil
est encre (fin du titre en orange) et la carte de l'agence est gris clair à filet orange. Sur téléphone, l'admin
garde le tiroir de D42. Détails : `DESIGN.md`, `docs/charte-graphique.md`.

### D46. Changer le véhicule d'une réservation — Pris (05/12/2026)

Avant la remise des clés, l'agence peut passer une réservation sur une autre voiture libre (fiche réservation,
« Changer de véhicule », `changeBookingVehicle`). Le prix est **au choix de l'agence** : gardé tel que convenu (par
défaut) ou recalculé au tarif du nouveau véhicule avec le pourcentage de remise de la réservation ; un véhicule de
courtoisie SAV garde le tarif du partenaire. La caution devient celle du nouveau véhicule. Un avenant (ancien et
nouveau véhicule, prix, caution) est ajouté au contrat et le client signe à nouveau ; une facture déjà émise est
corrigée par avoir. Mêmes garde-fous qu'une réservation : verrou des deux véhicules, véhicule apte à sortir, rendez-vous
vérifiés, contrainte `Booking_no_overlap`. Jeune conducteur : seulement vers un véhicule qui l'accepte.

### D47. Options de véhicule — Pris (porteur, 08/12/2026)

Une même voiture peut se louer avec ou sans un équipement : la Duster avec ou sans sa tente de toit, sans créer une
deuxième fiche (l'immatriculation est unique). Une option (`RentalOption`) a un nom, une description montrée au client
à côté de la case et un **prix par jour**. Deux sortes : **propre à un véhicule** (créée sur sa fiche) ou **du catalogue**
(`/admin/vehicles/options`, droit Flotte), créée une fois puis activée véhicule par véhicule (`VehicleRentalOption`).
Le client la coche sur `/book`, l'agence sur `/admin/bookings/new` ; jamais sur un véhicule de courtoisie SAV.
Prix : jours facturés × prix par jour, **ajouté après la remise, jamais remisé** (comme la livraison, D38), dans
`totalCents` via `quoteRental`. `createBooking` relit en base les options que la voiture propose à cet instant ; une
option inconnue, d'une autre voiture ou désactivée refuse la commande (« le prix a changé »). L'option est copiée sur la
réservation (`BookingOption`, nom, description, prix) : la modifier ne change jamais un document émis. Elle suit les
recalculs (nouvelles dates, retour anticipé, offre, prolongation : chaque jour ajouté la facture aussi) ; un changement
de véhicule (D46) retire celles que la nouvelle voiture ne propose pas. Contrat (schéma 8) et facture (schéma 6, une
ligne par option) la montrent.

### D48. Suppression des données de test — Pris (porteur, 08/12/2026)

Des comptes et des véhicules d'essai (« 108 Test »…) se mêlent aux vrais en production. Le développeur (`/developer`,
section « Données de test ») peut **marquer** un compte client ou un véhicule comme données de test
(`User.isTestData`, `Vehicle.isTestData`, jamais modifiables ailleurs : `input: false` dans Better Auth), puis le
**supprimer définitivement avec tout ce qui s'y rattache** : réservations, contrats et avenants, factures et avoirs,
paiements, prolongations, états des lieux, dégâts, réparations, rendez-vous, photos et documents numérisés (fichiers
effacés du stockage après la transaction), remises qui lui sont réservées, connexions. Seul ce qui est marqué peut
partir : les vrais clients et véhicules gardent leurs documents (conservation légale, `docs/legal.md` section 4) et
passent toujours par la suppression ou le retrait habituels. Garde-fous : jamais un compte de l'équipe ; un véhicule
qui a des réservations de clients non marqués est refusé (les références sont listées) ; il faut retaper le nom ou
l'immatriculation ; le récapitulatif dit ce qui sera supprimé. Une ligne d'audit (`testData.purge`, compteurs, sans
nom du client) reste. Conséquence assumée : les numéros des factures supprimées laissent un trou dans la numérotation,
c'est pourquoi la suppression est réservée aux données de test.

Complément (porteur, 10/12/2026) : une **réservation seule** peut aussi être marquée (`Booking.isTestData`), pour une
réservation d'essai prise sur un vrai client ou un vrai véhicule. Retrouvée par sa référence, elle se supprime avec son
contrat, ses factures, paiements, prolongations, états des lieux et documents ; le client et le véhicule restent, comme
les dégâts relevés à ses états des lieux (sur la fiche du véhicule). Confirmation en retapant la référence. Une
réservation marquée ne bloque plus la suppression d'un véhicule de test.

### D49. États du véhicule à la place du bouton « hors service » — Pris (porteur, 10/12/2026)

Le bouton « Mettre hors service / Remettre en service » de la fiche véhicule devient un choix d'**état** : Disponible,
En attente, Garage, CT, Indisponible, HS (`Vehicle.holdReason`, enum `VehicleHold`). Tout état autre que Disponible met
le véhicule hors service (`inService` faux) : jamais proposé, pas de remise des clés. La contrainte
`Vehicle_hold_matches_service` (migration `vehicle_hold`) impose un état exactement quand le véhicule est hors service :
la recopier si les migrations sont régénérées. L'état des lieux de retour met « En attente » (remplacé par D53). « En location » ne se
choisit pas : il vient de la remise des clés. Un rendez-vous en cours s'affiche selon son type (CT, Indisponible, sinon
Garage) ; un dégât majeur ouvert s'affiche HS et un contrôle technique dépassé CT, sans changer l'état enregistré.

### D50. Retour modifiable après le départ, un seul bouton « Supprimer » — Pris (porteur, 10/12/2026)

La prolongation côté agence est jugée trop lourde. Tant que la voiture n'est pas rendue (et sans prolongation), l'agence
change la **date de retour** et le prix par jour depuis le bloc « Modifier les dates » de la réservation, comme avant le
départ (D36) : même verrou, même contrainte `Booking_no_overlap`, avenant, facture corrigée par avoir. Le départ, lui,
ne bouge plus (`rescheduleStartFixed`) et le changement de véhicule reste réservé à avant la remise des clés. La
différence de prix s'encaisse ou se rembourse au comptoir.

La fiche véhicule n'a plus qu'un bouton « Supprimer le véhicule ». Jamais loué et sans historique : effacé. Sinon il est
retiré de la flotte (caché partout, contrats et factures gardés : `docs/legal.md` section 4), ses rendez-vous à venir
sont annulés ; refusé seulement s'il a une réservation en attente, à venir ou en cours.

### D51. Le développeur supprime un compte client vérifié tout de suite — Pris (porteur, 10/12/2026)

Jusqu'ici, un compte à l'adresse vérifiée ne se supprimait que 48 h après un e-mail de prévenance. Le développeur peut
désormais le supprimer **tout de suite** (`/admin/users`, « Supprimer maintenant », `deleteVerifiedAccountNow`), y compris
s'il était déjà programmé, après une confirmation qui dit que c'est irréversible. Mêmes règles que la suppression
programmée (`deleteUserAccount`) : refus si une location n'est pas close, jamais un compte de l'équipe, archives gardées
s'il a déjà loué. La personne reçoit l'e-mail « compte supprimé » une fois la suppression faite ; ligne d'audit
`user.delete` (`immediate`).

### D52. Barre d'onglets en bas partout, sur téléphone — Pris (porteur, 10/12/2026)

Barre de l'équipe remplacée par D70. Remplace le point « Admin sur téléphone » de D42 (menu en haut à gauche, pas de barre en bas). Sur téléphone, la barre
du bas est **toujours visible** : sur le site public dès l'arrivée sur l'accueil (elle attendait un défilement), et dans
le back-office, sur la même base (`TAB_BAR`, `src/components/mobile-tab-bar.tsx`) : Accueil (tableau de bord),
Réservations (droit Réservations), Menu (le tiroir de toutes les rubriques) et Profil. Le « + » nouvelle réservation
n'apparaît plus que dans le back-office : sur le site public, il cachait le texte de l'accueil.

Les pages métier longues se découpent en onglets (`?tab=`, comme le tableau de bord), en boutons vers d'autres pages ou
en fenêtres d'information, une tâche par écran plutôt qu'une page à faire défiler. Première page : la fiche véhicule.

### D53. Au retour, le véhicule redevient disponible par défaut — Pris (porteur, 11/12/2026)

Le client trouvait le véhicule « systématiquement mis hors service » au retour (D49 mettait « En attente », sauf case
« prêt à repartir » cochée). L'état des lieux de retour propose maintenant « État du véhicule après ce retour » : Disponible
(par défaut), En attente, Garage, CT, Indisponible, HS. Tout autre choix que Disponible met le véhicule hors service avec
cet état (`afterReturn`, `recordInspection`). Un dégât majeur ouvert le bloque toujours, quel que soit l'état choisi.

### D54. Forfaits : un prix pour toute la location — Pris (porteur, 11/12/2026)

Le porteur veut des prix « au forfait », identiques quel que soit le nombre de jours (siège enfant 15 €), à côté des
options par jour (D47). Un forfait est une `RentalOption` globale d'unité `RENTAL` (enum `OptionUnit`, migration
`option_unit`) : créé dans « Options de location », section Forfaits, proposé avec **tous** les véhicules sans activation,
facturé une fois (`optionTotalCents`), jamais remisé, jamais refacturé par une prolongation. L'unité est copiée sur
`BookingOption`, le contrat (`price.options[].unit`) et la facture (ligne `flat`) : modifier un forfait ne change pas une
réservation prise. Les options par jour restent propres à un véhicule ou activées véhicule par véhicule.

Prix vu par le client (porteur, 11/12/2026) : jamais « 30 € + 35 € tente de toit ». Sur `/book`, le prix par jour
comprend les options par jour cochées, le total comprend les forfaits ; les options sont seulement nommées. Chaque case
montre le total de la location avec elle, pas son propre prix. L'agence, le contrat et la facture gardent le détail.

### D55. Brouillons de réservation de l'agence — Pris (porteur, 11/12/2026)

Le porteur veut pouvoir commencer une réservation et la finir plus tard. Un brouillon (`BookingDraft`, migration
`booking_draft`) garde l'adresse des étapes de `/admin/bookings/new` (paramètres de réservation seulement,
`readDraftQuery`) : un par client, remplacé quand on l'enregistre de nouveau, partagé par l'équipe (droit Réservations),
repris depuis n'importe quel appareil. Il ne bloque **jamais** le véhicule : seule une réservation le fait ; à la reprise,
la page revérifie tout (dates passées, voiture prise entre-temps). Supprimé quand la réservation de ce client est passée
(`createAgencyBookingAction`), à la main, ou après 30 jours sans nouvel enregistrement (`/api/cron/bookings`).
Le motif d'un prix convenu, saisi au récapitulatif, n'est pas gardé. Client ou véhicule supprimé : le brouillon part avec
le client, perd le véhicule.

### D56. Brouillon de la réservation en ligne, dans le navigateur — Pris (porteur, 11/12/2026)

Le visiteur qui quitte le récapitulatif (`/book/<véhicule>`) le retrouve : la page s'enregistre dans **son navigateur**
(`localStorage`, `src/lib/online-draft.ts`), avec ou sans compte ; rien n'est envoyé au serveur, aucune donnée
personnelle n'est gardée (véhicule, dates, options, code). Un bandeau « Réservation à terminer » (layout, masqué sur
`/book`, `/admin`, `/developer`) propose « Reprendre » ou l'oublier. Il ne bloque jamais le véhicule ; la reprise
refait toutes les vérifications. Oublié une fois commandé, au départ passé ou après 14 jours. Pas de reprise sur un
autre appareil (ce serait un brouillon en base, comme D55, réservé aux comptes).

### D57. Prolongation en ligne : acceptée seule dans les limites d'une commande en ligne — À valider (audit 16/12/2026)

Une prolongation demandée par le client n'est acceptée seule (`autoApproveExtensions`) que si la location entière reste
dans `RENTAL_POLICY.maxOnlineRentalDays` et si le retour ne dépasse pas l'horizon en ligne plus cette durée
(`extensionWithinOnlineLimits`, `src/lib/extension.ts`). Au-delà, pas de refus : la demande passe « en cours » et
l'agence l'accepte ou la refuse (mécanisme existant, `decideExtension`) ; le véhicule n'est pas bloqué en attendant.
Une réservation prise par l'agence au-delà de la durée en ligne suit la même règle. L'agence prolonge sans limite.
`requestExtensionAction` est limitée à 10 demandes par compte et par heure (`allowAttempt`). Audit securite-2.

### D58. Sauvegardes chiffrées hors serveur et supervision externe — À valider (audit 16/12/2026)

Complète D5. Chaque nuit, `deploy/backup.sh` garde le dump (14 jours) et l'archive des photos (1 an) sur le
serveur, en clair (à côté de la base, rien de plus à voler), et en envoie une copie **chiffrée avec age** dans un
bucket S3 donné par `.env.ops` (fichier des scripts du serveur, jamais lu par l'application) : `daily/` gardé
30 jours, `monthly/` (le 1er) 12 mois, par règles de cycle de vie du bucket. Seules les **clés publiques** sont sur
le serveur ; les deux clés privées (développeur, propriétaire) restent dehors : un vol du serveur ou de la clé S3 ne
permet pas de lire les copies. Clé S3 réservée au bucket et en écriture seule (ni lecture ni suppression), versionnage
si le fournisseur le propose. Copie hors serveur absente ou en échec = sauvegarde en échec. Dump relu
(`pg_restore --list`) avant d'être gardé ; copie avant les migrations (`backup.sh pre-migration`, §8 du guide).
`deploy/restore-test.sh` restaure une copie dans une base jetable et vérifie des comptages, avant le lancement puis
chaque trimestre. Supervision par un service extérieur : `/api/health` toutes les 5 min (base interrogée, 3 s au
plus, `503` sans détail), battements au format Healthchecks (`<url>`, `<url>/fail`) de la sauvegarde
(`BACKUP_PING_URL`), de `/api/cron/bookings` (`CRON_BOOKINGS_PING_URL`, jamais bloquant) et du contrôle horaire
disque/certificat (`deploy/check-server.sh`). Écartés : chiffrement gpg symétrique (le mot de passe serait sur le
serveur), copie rclone en clair (D5), sauvegarde gérée par le fournisseur seule (même compte que le serveur).

### D59. Frais de retour : retard et carburant, au barème du propriétaire, décidés par l'agence — À valider (audit 16/12/2026)

Le porteur n'a pas donné de montants : le **propriétaire** fixe le barème dans `/admin/return-fees` (`SiteSettings`,
migration `return_charges`, journalisé `site.returnFees`) ; un montant vide = frais coupés, rien n'est proposé (état
initial). **Retard** : rien pendant la tolérance (minutes) après la fin prévue (`endAt`, déplacée par une
prolongation ; un retour anticipé n'est jamais en retard) ; au-delà, chaque heure entamée depuis la fin prévue au prix
horaire, **plafonné au prix d'un jour de la location (`dailyRateCents`) par tranche de 24 h entamée** : jamais plus
que louer un jour de plus, la règle la plus simple à défendre. **Carburant** : chaque huitième de jauge manquant par
rapport à l'état des lieux de départ (`Inspection.fuelEighths`, batterie pour une électrique) au prix du huitième, plus
un forfait de service facultatif. Calcul pur `src/lib/return-charges.ts`, heures en instants absolus (UTC).
Ce n'est qu'une proposition (comme `suggestDailyRate`) : sur la réservation rendue et payée, l'agence (droit
Réservations) facture tel quel, change le montant avec un motif obligatoire, ou ne fait rien. Frais retenus =
`BookingCharge` (un par sorte, montant > 0, `BookingCharge_amount_positive`), **jamais modifiés** : une erreur se
**retire** (ligne supprimée, journalisée `booking.chargeRemove`) puis se refacture. Hors `Booking.totalCents` : ajoutés
au solde (`settleBalance`, bandeau « Reste à encaisser ») et à la facture, corrigée comme D36 (avoir + nouvelle
facture, même numérotation), en lignes `LATE_RETURN` / `FUEL` (schéma 7), jamais remisées ; payée quand le solde est
encaissé ; un frais retiré après paiement donne un remboursement par le même bloc. Pas de frais sur un véhicule de
courtoisie (D34 : tarif convenu avec le partenaire). Lecture seule dans l'espace client, export RGPD, purge D48.
CGL art. 4 et 5 : renvoient au barème en vigueur affiché à l'agence (plus de montants écrits dans le texte).

### D60. Journal des e-mails envoyés — À valider (audit 16/12/2026)

Chaque e-mail passe par `sendEmail` (`src/server/email.ts`), seule porte, qui écrit une ligne `EmailLog` (migration
`email_log`) par tentative : **modèle** (clé de `email-templates`, posée par `build()`), destinataire, date, état
`SENT` (avec le Message-ID du serveur SMTP), `FAILED` (code court `EAUTH 535`, jamais le message du serveur, qui peut
citer la configuration) ou `SKIPPED` (adresse `.invalid`, SMTP absent en développement), et la réservation ou le compte
concernés quand l'appelant les donne (`bookingId`, `userId`, champs facultatifs de `Email`, jamais envoyés). **Jamais**
le sujet, le corps, un lien, un jeton, un code de double authentification ni une pièce jointe : la ligne est construite
par `emailLogEntry` (`src/lib/email-log.ts`, testée), qui ne recopie que ces champs. Une écriture en échec ne fait
jamais échouer l'envoi (trace serveur seulement). Lecture : onglet « E-mails envoyés » de `/admin/audit/emails`
(droit Audit, filtres état / modèle / adresse, 50 par page) et liste « E-mails envoyés » sur la fiche réservation
(droit Réservations). Conservation **1 an** (`RETENTION.emailLogYears`, `purgeEmailLogs`) ; à la suppression d'un
compte (`deleteUserAccount`), les lignes restent mais l'adresse devient `erased@deleted.invalid` (lignes du compte, de
ses réservations ou à son adresse actuelle) ; limite acceptée : une ligne envoyée à une ancienne adresse du client
(e-mail changé depuis), sans compte ni réservation (lien de vérification du nouvel e-mail, réinitialisation), garde
cette adresse jusqu'à la purge à 1 an, et l'export RGPD ne la montre pas ; les e-mails envoyés après la suppression (« compte supprimé ») sont journalisés
sans adresse ; purge D48 (réservations et client de test). **Dans l'export RGPD** (modèle, date, état) : ce sont des
données sur la personne (art. 15), sans contenu ni secret. Écartés : garder le sujet (il peut porter un code), garder
le corps pour le renvoyer (liens à jeton), journal dans un service extérieur (une donnée client de plus chez un tiers).

### D61. Documents PDF : pièces jointes et modèle versionné — À valider (17/12/2026)

Demande du propriétaire : joindre les PDF aux e-mails et un espace pour modifier les PDF. Jusqu'ici le contrat et la
facture n'étaient que des pages web imprimées par le navigateur, et les e-mails ne portaient qu'un lien.

**Génération** : côté serveur avec `@react-pdf/renderer` (`src/server/pdf/`, `server-only`), dans la langue du
document : contrat et CGL dans la langue du contrat (notes et CGL y sont figées), facture du client dans sa langue,
facture du partenaire dans celle de l'appelant ; fuseau `Indian/Reunion`. Polices Poppins et Barlow Condensed (licence
SIL OFL 1.1, fichiers et licences dans `public/fonts/pdf/`, copiés par le Dockerfile avec `public/`) : Helvetica
intégrée ne sait pas écrire l'espace fine insécable de `Intl` (remplacée par une insécable, `pdfText`).

**E-mails avec pièce jointe** (le lien reste) : contrat à signer et nouveau
« contrat signé » (envoyé quand la seconde signature complète le document, avenants compris), facture du client (avec
l'avoir après une correction, désormais envoyée au client aussi), facture du partenaire SAV (facture, contrat en variante « e-mail » et photo du bon de commande, depuis le
24/12/2026 ; le client d'un véhicule de courtoisie ne reçoit que le contrat). Les pièces jointes sont fabriquées au
moment de l'envoi, dans `after()` (`Email.attachments`, fonction paresseuse) : la page n'attend jamais un PDF. Si la
fabrication échoue ou dépasse 8 Mo, l'e-mail part **sans** pièce jointe (le lien suffit) et le serveur trace
`[email attachment failed]` sans adresse ni contenu. `EmailLog` (D60) ne change pas : ni nom, ni nombre, ni contenu
de pièce jointe.

**CGL** (demande du propriétaire, 24/12/2026) : plus de PDF des CGL joint à « réservation reçue », l'e-mail renvoie
à la page `/terms` du site. Le support durable (L221-13) reste le contrat envoyé à signer, qui reprend le texte
intégral des CGL figées.

**Mise en page de la facture (24/12/2026, modèle du propriétaire)** : titre et dates à côté du logo, sans bandeau
d'en-tête ; les deux parties ; les références du partenaire (OR, immatriculation, bon de commande) ; tableau en HT
(description, quantité, prix unitaire HT, TVA, total HT) ; totaux HT, TVA, TTC ; type de transaction et TVA sur les
encaissements. Facture restant à payer (partenaire, solde dû) : date d'échéance à 30 jours (`INVOICE_PAYMENT_DAYS`) et
coordonnées bancaires, saisies dans `/admin/legal` (jamais affichées sur la page Mentions légales) et figées à l'émission
(`InvoiceContent.dueAt`, `bank`, absents des factures antérieures). Entre professionnels (partenaire) : pas d'escompte,
pénalités de retard et indemnité de 40 € (art. L441-10 du code de commerce). Pas de numéro de devis : Locali n'en fait pas.

**Contrat envoyé par e-mail** (variante `"email"`, `maskContractForEmail`) : ni numéro de permis, ni numéro de pièce
d'identité, ni date de naissance (conducteur et conducteur additionnel), remplacés par « Indiqué sur l'original, jamais
repris dans un e-mail » (`docs/legal.md`). L'adresse et les signatures dessinées restent. Le PDF complet n'est servi
qu'au personnel.

**Modèle des documents** (`DocumentTemplate`, migration `document_templates`) : logo, couleur d'accent de la charte,
coordonnées de l'agence en en-tête, mentions en pied de page, textes en haut et en fin de facture et de contrat,
clauses particulières du contrat (en plus des CGL). Jamais modifié : chaque publication est une nouvelle version
numérotée, avec une ligne d'audit. Un document s'affiche avec la version **en vigueur à sa date** (création du
contrat, émission de la facture), la présentation par défaut avant toute version : un PDF émis se régénère toujours
à l'identique. Les textes et clauses du contrat sont en plus **recopiés dans le contrat** à sa création (schéma 9,
clé `custom`) : l'empreinte de la signature les couvre.

**Espace `/admin/documents`** (droit Juridique, menu Gestion) : en-tête et pied, textes et clauses du contrat (avec
aperçu sur un document fictif, dans un nouvel onglet), documents d'une réservation retrouvée par sa référence (voir,
télécharger, PDF tel qu'envoyé, renvoyer au client ou au partenaire), historique des versions. **Corriger un document
émis** n'y modifie rien : une facture se corrige par un avoir et une nouvelle facture (D36, droit Paiements), un
contrat par un avenant (droit Réservations) ; l'espace mène à ces écrans, le PDF corrigé est produit ensuite.

**Accès aux PDF** : `/api/admin/documents/{contract|terms|invoice}/{id}` réservé au personnel (droit Juridique, ou
Réservations pour le contrat et les CGL, Paiements pour une facture), jamais en cache, une ligne d'audit
(`documents.pdf`) par ouverture. Le contrat **complet** (permis, pièce d'identité, date de naissance) reste au droit
Réservations : avec le seul droit Juridique, le contrat s'ouvre tel qu'envoyé par e-mail. Le droit Juridique ouvre en
revanche les factures et avoirs d'une réservation (montants, nom et adresse du client), pour les renvoyer : c'est
l'objet de l'espace. Une facture au partenaire SAV part dans la langue de l'appelant : l'espace propose les deux
langues. Les aperçus (`/api/admin/documents/preview`, même origine seulement, et
`/api/admin/documents/template/{version}`) ne montrent que des données fictives. Le client reçoit ses PDF par e-mail :
aucune nouvelle adresse publique.

**Mise en page** : l'en-tête et le pied de page se répètent sur chaque page ; les marges du texte grandissent avec les
coordonnées et les mentions saisies (`pageMargins`), pour que rien ne passe dessous. Un avenant long se poursuit sur
la page suivante, jamais coupé. Le contrat s'affiche avec la version du modèle dont il a recopié les clauses
(`custom.templateVersion`). **Couleurs du PDF** : valeurs fixes d'impression (`PDF_ACCENTS`, `PDF_COLORS`), seule
exception aux jetons de la charte (une page blanche, sans mode sombre) ; la pastille de l'éditeur montre cette valeur.
Si l'orange de la charte change, les changer avec (`docs/charte-graphique.md`).

Écartés : PDF fabriqué par un navigateur sans tête (Chromium dans l'image, lourd), PDF stocké à l'émission (un
fichier de plus à sauvegarder et purger, alors que le contenu figé suffit à le refaire), modification d'un document
émis depuis l'espace (interdit : avoir ou avenant).

### D62. Départ ou retour de nuit : validation par l'agence — Pris (porteur, 24/12/2026)

Une réservation **en ligne** (avec ou sans compte) dont le départ ou le retour tombe entre 19 h (inclus) et 7 h (exclu),
heure de l'agence, n'est plus confirmée d'office (exception à D32) : elle reste `PENDING` (`Booking.needsApproval`)
et bloque le véhicule. Sans compte, le client clique d'abord sur son lien. L'agence (droit Réservations) est alertée, puis
valide en haut de la fiche (`approveNightBooking`, e-mail « réservation de nuit validée ») ou refuse par l'annulation
habituelle. Elle a **une heure** à partir de la demande (la commande, ou le clic sur le lien sans compte ;
`Booking.approvalDueAt`, `RENTAL_POLICY.nightApprovalMinutes`, demande du porteur du 24/12/2026) : sans validation,
`expireStaleBookings` l'annule (motif `notApproved`). Refus ou
absence de validation : le client reçoit l'e-mail « réservation indisponible » (seule exception aux e-mails
d'annulation coupés par D32, demande du porteur du 24/12/2026), sauf s'il a lui-même demandé l'annulation. La règle est annoncée au client avant la commande, sur sa réservation et dans l'e-mail « réservation reçue ».

Horaires : `RENTAL_POLICY.nightStartHour` et `nightEndHour` ; règle pure dans `src/lib/night-hours.ts`. Une
prolongation en ligne avec un retour de nuit n'est plus acceptée seule : l'agence répond (D57). Les réservations prises
par l'agence ne sont pas concernées. Celles faites en ligne avant cette règle gardent leur état.

À faire : les CGL en vigueur disent encore que la réservation est confirmée dès la commande et que la prolongation est acceptée immédiatement ; publier une nouvelle version.

### D63. Incidents de location — Pris (porteur, 24/12/2026)

L'agence (droit Réservations) déclare sur la fiche réservation un incident de la location : **accident / sinistre**,
**panne / dépannage** ou **vol / vandalisme** (`BookingIncident`, `src/lib/incident.ts`, `src/server/incidents.ts`).
Date et heure à l'heure de l'agence, jamais dans le futur ; lieu, description, puis selon le type le tiers (accident),
le n° de plainte (vol) ou le remorquage (panne). Le client ne déclare rien en ligne : il appelle l'agence.

Suivi : Ouvert → En cours → Clos ; clore demande l'issue (assurance, réparation, véhicule retrouvé…), contrainte
`BookingIncident_closed_has_note` (migration `booking_incidents`, à recopier si les migrations sont régénérées) ; un
incident clos peut être rouvert. Changement conditionnel à l'état lu (deux clics = un seul changement), journalisé
(`incident.report`, `incident.update`). Case « Mettre le véhicule hors service » : état « HS » (D49) dans la même
transaction, jusqu'à ce que l'agence change l'état. L'incident garde aussi le véhicule (`vehicleId`), pour l'historique
même après un changement de véhicule (D46).

Ni e-mail, ni frais automatiques : une franchise ou des réparations se facturent par les frais de retour (D59). Les
incidents vont dans l'export RGPD du client (sans le nom du personnel) et partent avec une réservation de test (D48).

### D64. Droits spéciaux donnés par le développeur — Pris (porteur, 24/12/2026)

Au-delà des domaines (`adminPermissions`, rôles d'équipe), certains droits ne se donnent que par le **développeur**,
à un membre de l'équipe (admin ou propriétaire), dans `/admin/users` (« Gérer le compte ») : `User.specialGrants`
(`src/lib/special-grants.ts`), jamais déclaré à Better Auth (le compte ne peut pas se l'attribuer), lu en base à chaque
usage (`hasSpecialGrant`, jamais la session), journalisé (`user.specialGrant`), affiché à toute l'équipe en pastille. Le
développeur les a tous ; un compte qui n'est plus de l'équipe n'en ouvre aucun.

Premier droit : **supprimer une réservation** (`DELETE_BOOKINGS`). Bouton en bas de la fiche réservation, avec
confirmation : la réservation part définitivement avec ses factures, paiements, contrat et états des lieux, comme une
réservation de test (D48, `deleteBookingForGood`) ; les dégâts relevés restent sur la fiche du véhicule, le client reste.
Journalisé (`booking.delete`, référence et nombres). Conséquence assumée par le porteur : un trou dans la numérotation
des factures ; pour une vraie location facturée par erreur, l'avoir reste la voie normale.

### D65. Modifier ou supprimer un rendez-vous véhicule, même passé ou en cours — Pris (porteur, 24/12/2026)

Un rendez-vous (« Indisponible », garage…) posé trop long bloquait le véhicule sans recours. Un clic sur le rendez-vous
dans le calendrier du véhicule (ou « Modifier » dans la liste) ouvre une fenêtre qui en change le type, les dates et les
précisions, ou le supprime, qu'il soit à venir, en cours ou passé (`updateAppointment`, `src/server/appointments.ts`,
journalisé `appointment.update`). Même verrou du véhicule qu'à la pose : la modification est refusée si le nouveau
créneau touche une réservation en attente ou confirmée, dont la référence est donnée.

Sous le calendrier, l'onglet Agenda liste aussi les réservations du véhicule à venir ou en cours (en attente ou
confirmées, fin indéterminée comprise), chacune menant à sa fiche (droit Réservations).

### D66. Deux environnements séparés et environnement client — Pris (porteur, 24/12/2026)

Un membre de l'équipe connecté (admin, propriétaire, développeur) est renvoyé vers `/admin` depuis les pages client
(accueil, voitures, réservation, aide, espace client) : `StaffToConsole` (`src/components/staff-to-console.tsx`). Restent
ouverts : son profil et sa sécurité (`/account/profile`, `/account/security`, double authentification), les liens envoyés
par e-mail (documents, signature, désabonnement) et les pages légales. Ce n'est qu'un aiguillage, pas une protection.

`/admin/site` (« Environnement client », menu Gestion, droit Marketing) :

- **Voir en tant que client** : formulaire simple vers `/api/view-as` (cookie `locali_view_as`, 2 h, httpOnly), qui lève le
  renvoi ; un bandeau en haut du site ramène au back-office. Le membre reste connecté sous son compte : une réservation en
  ligne lui est refusée comme avant (compte de l'équipe). Le bouton « Voir l'accueil du site » du menu, le logo et, au téléphone, le
  même bouton du Menu (D70) font de même (25/12/2026) ; sans le droit Marketing, ils mènent au tableau de bord.
- **Message sur le site** : en français et en anglais (vide = le français), couleur d'état, jusqu'à un jour inclus
  (`SiteSettings.siteMessage*`, `activeSiteMessage`), en haut des pages client.
- **Thème de saison** (`SiteSettings.siteTheme`) : voir D69. La charte (couleurs, contrastes) ne change pas.
- **Voitures sur le site** : affichées ou masquées (`Vehicle.active`, droit Flotte pour changer), comme la case « Affiché
  sur le site » de la fiche véhicule.

### D67. Règles ajoutées par l'audit des failles logiques — À valider (audit 24/12/2026)

Tests : `account-links`, `booking-abuse`, `payment-abuse`, `staff-abuse`, `partner-invoice-page` (`src/server/*.db.test.ts`).

**Comptes et liens**

- Un lien de confirmation ou de changement d'adresse ne sert qu'à la personne connectée au compte (`emailLinkRefusal`,
  `src/lib/auth.ts`) ; un lien de changement d'adresse plus ancien que le mot de passe ou que le compte est périmé.
- Un compte à l'adresse non confirmée n'entre pas dans l'équipe. En sortir retire les droits spéciaux (D64), la demande
  d'agenda et le partage fait à l'adresse du compte ; un partage fait à une autre adresse se retire à la main (D43).
- Changer le nom du compte annule la vérification du permis.
- Un client ne supprime pas son compte tant que des frais de retour sont impayés ou qu'un incident est ouvert.

**Réservations**

- Quota en ligne : par boîte mail (`nom+1@` = `nom@`), et une voiture non récupérée compte jusqu'à sa date de retour.
- Une demande de nuit (D62) déplacée de jour par l'agence est confirmée ; l'annulation automatique ne touche que les
  réservations encore en attente.
- Clés : le permis vérifié doit être celui du conducteur du contrat (`licenseVerifiedFor`), tout le dû doit être payé
  (facture corrigée et prolongations comprises) et la voiture ne doit pas être promise à un autre client avant.
- Prolongation acceptée seule : seulement si le permis, et le contrôle technique d'une voiture sortie, couvrent le nouveau
  retour, et si la voiture n'est pas hors service. Sinon l'agence tranche.
- Une réservation se supprime (D64) une fois la voiture rendue. Une note demande un état des lieux de départ.

**Argent**

- L'encaissement au comptoir envoie le total affiché ; s'il a changé entre-temps, il est refusé (`balanceChanged`).
- Une prolongation jamais payée se retire (`withdrawExtension`) ; une demande faite avant un changement de prix est refusée.
- Un supplément payé en ligne après l'annulation est remboursé, sans facture.
- Véhicule de courtoisie : tarif du partenaire jamais modifiable sur la fiche ; retour en retard facturé aux jours réels.

**Ordre des verrous** : la réservation (`FOR UPDATE`), puis le véhicule (`lockVehicle`). L'inverse crée des interblocages.

**Remise et prolongation** — Pris (porteur, 24/12/2026) : la remise d'une réservation vaut pour toute la location,
prolongation comprise, même quand la remise est limitée à une durée que la prolongation dépasse (CGL art. 12).

### D68. Signature du client sur les états des lieux — Pris (porteur, 24/12/2026)

- **Sur place** : à la dernière étape de l'état des lieux, le client signe sur l'appareil de l'agence. La signature part
  avec l'état des lieux ; toute modification faite après avoir signé vide le cadre. Le membre de l'équipe est le témoin.
- **De son côté** : le client voit l'état des lieux et sa signature dans son compte (`/account/bookings/<id>`). Pas signé
  sur place : il peut le signer là, ou plus tard à l'agence (« Faire signer sur place », fiche réservation).
- Jamais bloquante : les clés se remettent et le retour s'enregistre sans signature, le dossier dit « Pas encore signé ».
- Le signataire est le client de la réservation, jamais un nom saisi. Un dégât ajouté ensuite demande une nouvelle
  signature ; l'ancienne reste en base. Le départ ne se signe plus une fois la voiture rendue ; un état des lieux recopié du papier (D28)
  ne se signe pas.
- `InspectionSignature` (nom, dessin, date, IP, navigateur, empreinte, témoin), supprimée avec l'état des lieux.

### D69. Vrais thèmes de saison — Pris (porteur, 25/12/2026)

Remplace la frise de pictogrammes de D66. Chaque thème habille le site : une guirlande sous l'en-tête, un
chapeau sur le profil (et sur l'onglet « Mon compte » au téléphone), un objet à toucher.

| Thème     | Chapeau             | Objet      | Au clic                    | En continu                  |
| --------- | ------------------- | ---------- | -------------------------- | --------------------------- |
| Noël      | bonnet rouge        | sapin      | aiguilles et boules        | neige qui s'accumule en bas |
| Nouvel an | chapeau de fête     | bouteille  | confettis                  | quelques confettis          |
| Pâques    | oreilles de lapin   | panier     | œufs et pétales            | pétales                     |
| Été       | chapeau de paille   | palmier    | feuilles et noix de coco   | pétales de flamboyant       |
| Halloween | chapeau de sorcière | citrouille | chauves-souris et feuilles | feuilles mortes             |

- **Pages calmes** : là où le client saisit, signe ou paie, il ne reste que la guirlande et le chapeau (`seasonPlace`).
- **Back-office** (demande du porteur, 25/12/2026) : guirlande plus petite et fixe, dans la bande vide au-dessus de la page
  (sous la barre de titre au téléphone), et chapeau sur le profil. Ni neige ni objet ; aucun titre, chiffre ou bouton couvert.
- **Jamais gênant** : rien ne prend le clic sauf l'objet ; la neige s'arrête à 58 px (26 px au téléphone, au-dessus des
  onglets). « Arrêter l'animation » dans le pied de page (retenu par le navigateur) ; coupée d'office si l'appareil demande
  moins d'animations ; en pause quand l'onglet est caché.
- Code : `season-decor.tsx`, `season-scene.tsx`, `src/lib/season-engine.ts` ; dessins dans `public/brand/season/` ; couleurs
  `--season-*` de `globals.css`, réservées à ces dessins. Aucune dépendance ajoutée.

### D70. Une seule barre pour l'équipe, réservation étape par étape — Pris (porteur, 28/12/2026)

- **Barre du bas** : l'équipe n'a plus qu'une barre au téléphone, la même dans le back-office et sur le site
  (`ConsoleTabs`, `src/components/admin/console-tabs.tsx`) : Véhicules, Réservations, « + » au milieu, Tâches, Menu. Le
  profil et l'accueil du site sont dans le Menu. Sans le droit Flotte, le tableau de bord prend la première place. Un compte
  à qui le back-office est fermé (double authentification à activer) garde la barre du site (`staffConsoleOpen`).
- **Réservation par l'agence** : une étape par écran, sur tous les appareils (`src/lib/agency-steps.ts`) : client, permis,
  véhicule et dates (puis récapitulatif), état des lieux, contrat. Une étape ne s'ouvre que si les précédentes sont remplies.
  Les deux dernières se font sur la fiche réservation, où caution et paiement restent demandés avant les clés.
- **Scan** (`src/lib/id-scan.ts`, `photo-text.ts`) : pièce d'identité par sa zone de lecture (nom, prénom, naissance, numéro ;
  rien si la clé de contrôle est fausse), permis carte : recto (numéro, expiration), verso (date d'obtention, colonne 10,
  ligne B, jamais la date 4a). Photo lue dans le navigateur, ni envoyée ni gardée ; l'agence compare avec l'original.
- **Contrat après l'état des lieux** : l'étape de signature vient en dernier et reste demandée après la remise des clés.
- **État des lieux** : quatre étapes sur tous les écrans. Kilométrage facultatif au retour, obligatoire au départ.
- **Voitures proposées** : une voiture sortie et non rendue, même en retard, n'est plus proposée pour « Déjà en cours »
  (`listPaperVehicles`) ; sans dates choisies, une voiture dont la réservation est en cours non plus.

### D71. Fiche réservation en blocs, copies de facture, rappel du kilométrage — Pris (porteur, 28/12/2026)

- **Fiche réservation** : comme la nouvelle réservation, une étape à l'écran à la fois (`StepTabs`) ; les numéros ouvrent les
  autres. Le reste est en blocs repliés (`FileFold`), qui s'ouvrent seuls quand quelque chose attend. Un véhicule de
  courtoisie n'affiche plus de caution.
- **Photo du permis** : dans l'étape du permis, avant comme après sa vérification ; dans « Permis et pièce d'identité »
  une fois les clés remises.
- **Copies d'une facture** : jusqu'à 5 adresses, un e-mail chacune. Pour une location, la facture seule, sans le contrat ni son
  lien (il permet de signer à la place du client) ; pour le SAV, le même envoi que le partenaire. Le destinataire habituel
  ne reçoit rien de plus. Le journal d'audit garde le nombre de copies, pas les adresses.
- **Kilométrage au retour** : facultatif, avec un rappel sur l'état des lieux, la fiche et la page Tâches (30 jours, tant
  que la voiture n'est pas repartie). Saisi une seule fois ; un état des lieux déjà signé est alors à signer de nouveau.
- **Textes** : aides, confirmations et erreurs réduites à l'essentiel. Textes légaux, contrats et e-mails inchangés.

### D72. Corriger le conducteur du contrat — Pris (porteur, 28/12/2026)

- **Problème** : une date de naissance mal saisie à la réservation, corrigée ensuite sur la fiche client, bloquait l'étape
  du permis (la réservation garde sa copie du conducteur) et laissait la mention « Jeune conducteur ».
- **Choix** : bouton « Corriger le conducteur du contrat » dans l'étape du permis, avant la remise des clés. La réservation
  reprend la fiche client ; jeune conducteur et caution sont recalculés (sauf caution déjà bloquée en ligne ou véhicule de
  courtoisie). Un avenant montre l'ancien et le nouveau conducteur ; les signatures sont à refaire.
- **Jamais automatique** : le contrat peut nommer une autre personne que le client (D37), l'agence décide. Un permis expiré
  avant la fin reste un refus. Le total et la facture déjà émise ne changent pas.

### D73. Rendez-vous véhicule sans date de fin — Pris (porteur, 31/12/2026)

- **Choix** : case « Durée indéterminée » sur un rendez-vous (Indisponible, Garage…) : le véhicule est bloqué jusqu'à ce que
  l'agence termine, modifie ou supprime le rendez-vous. Refusé, comme les autres, si une réservation à venir existe.
- **Technique** : `endAt` vaut `OPEN_END` (an 9999), pas nul : toutes les règles de disponibilité s'appliquent sans cas
  particulier ni migration. À l'écran, toujours passer par `knownEnd`. Google Agenda ne montre que le début.

### D74. Tableau de bord cliquable, contrat en cours en rouge, moins de doublons — Pris (porteur, 31/12/2026)

- **Tableau de bord** : une location s'ouvre en touchant toute sa carte (`BookingPopup`) : voiture, contrat, prolongation. Plus de
  bouton « Saisir le retour » : le retour se saisit depuis la fiche de location (lien en haut de la fenêtre) ou la page Tâches.
  Un départ du jour ouvre toujours sa fiche, à l'étape en cours.
- **Véhicules** : dates du contrat en cours en rouge (liste et fiche). Une voiture non rendue garde les dates de son dernier
  client, même si la réservation suivante a commencé. Le crayon remplace les boutons de la fiche.
- **À compléter** : plus de rappel ni dans la liste ni en bandeau ; un petit signe d'attention sur la fiche mène au premier
  champ à remplir (`#gap-…`). Ces voitures ne comptent plus dans « À surveiller ».
- **Fiche de location** : voiture, client, dates et lieu une seule fois, en haut, avec les liens. Âge, ancienneté du permis,
  e-mail et kilométrage sont sur les fiches client et véhicule.

### D75. Prêt SAV recopié du papier sans bon de commande — Pris (porteur, 31/12/2026)

- **Problème** : un prêt déjà terminé sans numéro de bon ne s'enregistrait pas ; avec son bon, il n'était jamais facturé ;
  une voiture sortie sans bon et en retard était proposée à un autre client, et son retour refusé.
- **Choix** : sans bon, la réservation reste en attente, même voiture rendue. La saisie du bon la clôt et émet la
  facture. Avec son bon, un prêt déjà terminé est facturé dès l'enregistrement. L'envoi au partenaire est manuel (D81).
- **Technique** : `outNow` compte une voiture sortie en attente du bon ; `confirmPartnerOrder` répond `invoiced`.

### D76. Le client d'un prêt SAV n'a que son contrat — Pris (porteur, 31/12/2026)

- **Choix** : le prix et la facture concernent le partenaire. Le client ne les voit plus dans son compte (liste, fiche,
  adresse directe de la facture), ni dans l'e-mail de prolongation, ni dans l'export de ses données.
- **Contrat** : sans prix non plus depuis D82.

### D77. Retirer la date de retour d'un prêt SAV — Pris (porteur, 31/12/2026)

- **Problème** : un prêt SAV pouvait être créé sans date de retour, mais une date déjà saisie ne pouvait plus être retirée.
- **Choix** : case « Retour non connu » dans « Dates ou prix par jour » de la fiche réservation, avant ou après la remise des
  clés, tant que le prêt n'est ni rendu, ni prolongé, ni facturé. Un avenant s'ajoute au contrat (à signer de nouveau) ;
  la réception fixe la fin et le prix. Décocher la case remet une date.
- **Technique** : `rescheduleBooking` avec `end: null`, mêmes règles que D42 (`openEndHold`, contrainte `Booking_open_end_sav`).

### D78. L'e-mail de prolongation ouvre le contrat, sans compte — Pris (porteur, 31/12/2026)

- **Problème** : le lien menait à la page du compte : 404 avec un autre compte connecté, connexion impossible pour un client
  créé par l'agence (pas de mot de passe).
- **Choix** : prolongation acceptée = lien personnel du contrat (`/sign/…`), qui montre la prolongation et permet de la signer.
  Refusée = page du compte, d'où vient toujours la demande.

### D79. « En location » : une seule règle pour tous les écrans — Pris (porteur, 31/12/2026)

- **Problème** : une voiture sortie sans bon SAV, ou dont la remise des clés n'était pas saisie, était « Disponible » sur
  certains écrans et « En location » sur d'autres.
- **Choix** : en location = remise et non rendue, ou location commencée et pas finie. Même règle dans la liste, la fiche, le
  tableau de bord et la nouvelle réservation. Un prêt SAV sorti sans bon est « En cours » ; le bon reste demandé dans l'onglet SAV.
- **Technique** : `onHire` (`src/server/appointments.ts`) pour l'affichage ; `outNow` reste la règle du blocage.

### D80. Prolonger un prêt SAV sans date de retour — Pris (porteur, 31/12/2026)

- **Choix** : case « Retour non connu » dans le formulaire de prolongation de l'agence, même effet que D77 (avenant, fin et prix
  fixés à la réception). Possible aussi sur un prêt déjà prolongé, dont les dates restent modifiables tant qu'il n'est pas facturé.
- **Limite** : prêts SAV seulement (contrainte `Booking_open_end_sav`) ; une location payée par le client garde une date de fin.

### D81. Prêt SAV déjà terminé : facture jamais envoyée toute seule — Pris (porteur, 31/12/2026)

- **Choix** : quand la voiture est déjà rendue (prêt recopié du papier, ou bon de commande saisi après le retour), la facture est
  émise mais aucun e-mail ne part au partenaire. L'agence l'envoie depuis `/admin/documents` (« Renvoyer la facture au partenaire »).
- **Inchangé** : à la réception d'une voiture, la facture part au partenaire (D40).

### D82. Contrat d'un prêt SAV sans aucun prix — Pris (porteur, 31/12/2026)

- **Choix** : le contrat (page, impression, PDF, e-mail) n'affiche ni tarif, ni total, ni caution, ni jours facturés, avenants et
  prolongations compris : « Paiement : Pris en charge par le partenaire ». Valable aussi pour les contrats déjà émis.
- **Technique** : affichage seulement (`billedToPartner` de la réservation) ; le contrat enregistré n'est pas réécrit et garde le
  prix, donc les signatures restent valables. Le partenaire lit le prix sur sa facture.

### D83. Liste des véhicules : retour prévu cliquable, couleur selon l'urgence — Pris (porteur, 31/12/2026)

- **Choix** : « Retour prévu » ouvre la location (droit Réservations). Rouge en retard, ambre aujourd'hui ou demain, neutre
  ensuite ou sans date de retour ; le texte le dit aussi. Remplace le rouge permanent de D74 dans la liste.
- **Échéances cliquables** : dégâts → onglet Dégâts ; révision et contrôle technique → leur champ dans la modification de la fiche ;
  retour en retard → la location.
- **Technique** : `returnUrgency` (`src/lib/vehicle-state.ts`), jours à l'heure de l'agence.

### D84. Suivi de la réservation pour le client — Pris (porteur, 31/12/2026)

- **Choix** : la page « Ma réservation » dit l'état en une phrase, puis les étapes (réservation, contrat, paiement et facture,
  départ, retour) : fait, en ce moment, à venir, avec ce qu'il faut faire. Prêt SAV : pas d'étape paiement (D76).
- **E-mails** : « disponible dans votre boîte mail » seulement si l'e-mail est vraiment parti à l'adresse du client (`EmailLog`).
- **Technique** : `customerSteps` (`src/lib/booking-steps.ts`), `BookingProgress`, `src/server/booking-progress.ts`.

### D85. Réservation par l'agence : plus de case CGL — Pris (porteur, 31/12/2026)

- **Choix** : l'agence ne coche plus « le client a lu et accepté les CGL ». Le contrat reproduit leur texte complet et dit que le
  client les accepte en le signant ; l'e-mail « réservation reçue » aussi. En ligne, la case du client reste obligatoire.
- **Technique** : `termsVersion` gardée, `termsAcceptedAt` nul (`createBooking` ne l'accepte que de l'agence), `acceptanceText`.
  Les contrats déjà émis gardent « acceptation recueillie par l'agence ».
- **Conséquence** : sans signature du client, aucune trace de son acceptation. Faire signer avant la remise des clés.

### D86. Contrat pris à l'agence : signé sur place, ou envoyé à signer — Pris (porteur, 31/12/2026)

- **Choix** : créer la réservation n'envoie plus le lien de signature. À l'étape « Contrat », l'agence choisit : « Faire signer sur
  place », et le client reçoit son contrat signé par e-mail à la fin ; ou « Envoyer le contrat à signer par e-mail ».
- **Exception** : bon de commande SAV saisi plus tard, le client n'étant plus là : le lien part tout seul, sauf s'il a déjà signé.
- **Technique** : `CustomerSignTurn` (fiche et page contrat). L'étape contrat reste après l'état des lieux (D70), ouvrable avant.
