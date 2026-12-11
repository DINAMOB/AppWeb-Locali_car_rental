# Routes et droits par rôle

Ce document recense toutes les pages et routes API de Locali. Il indique qui peut les ouvrir et ce que chaque rôle peut faire. Il décrit l'application telle qu'elle est le 5 novembre 2026. À tenir à jour à chaque nouvelle page ou action.

Toutes les pages commencent par la langue : `/fr/...` ou `/en/...`. Elle est notée `/{langue}` ci-dessous et omise dans les tableaux.

## Les trois rôles

| Rôle         | Qui                                                                 | Comment on l'obtient                                                                                                                                               |
| ------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Visiteur** | Personne non connectée                                              | —                                                                                                                                                                  |
| **Client**   | Compte connecté, rôle `CLIENT`                                      | Inscription (`/sign-up`) ou connexion Google                                                                                                                       |
| **Admin**    | Compte connecté, rôle `ADMIN` (personnel) ou `OWNER` (propriétaire) | Admin : donné par le propriétaire (`/admin/users`), limité aux domaines cochés. Propriétaire : `npm run make-owner` ou le seed. Impossible à s'attribuer soi-même. |

Un admin est aussi un utilisateur connecté : il a accès à tout l'espace client (`/account`) en plus du back-office.

## Comment l'accès est contrôlé

- **Visiteur sur `/account` ou `/admin`** : redirigé vers `/sign-in?next=<page demandée>`, puis renvoyé vers cette page après connexion.
- **Client sur `/admin`** : la page « introuvable » s'affiche. Le back-office reste invisible ; un client ne peut même pas savoir qu'il existe.
- **Admin sans double authentification, en production** : redirigé vers `/account/security?required=1` jusqu'à ce qu'il l'active, sauf s'il s'est connecté avec une clé d'accès (assez forte à elle seule), ou si le développeur l'en a dispensé (« Double authentification facultative », badge dans l'équipe, D29).
- **Adresse inconnue** (par exemple `/fr/nimporte-quoi`) : page « introuvable » traduite.
- **Pages qui reçoivent un identifiant** (réservation, facture, contrat) : un client n'ouvre que **les siens**. Avec l'identifiant d'un autre client, il obtient la page « introuvable ».

La redirection rapide est faite par `src/proxy.ts`. Le vrai contrôle est `requireUser()` / `requireAdmin()` (`src/server/auth.ts`), appelé par chaque page et chaque action.

## 1. Routes visiteur (sans compte)

Ces pages sont ouvertes à tous, connectés ou non.

| Route                             | Contenu                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                               | Accueil : recherche rapide par dates, carrousel de la flotte, conditions de location                                                                                                                                                                                                                                                                                         |
| `/cars`                           | Flotte : filtres par dates, énergie, catégorie, boîte. Avec des dates, seules les voitures libres sont listées                                                                                                                                                                                                                                                               |
| `/cars/{id}`                      | Fiche d'une voiture : caractéristiques, notes, dates, simulation du prix et disponibilité en direct, Réserver                                                                                                                                                                                                                                                                |
| `/unsubscribe?u=…&t=…`            | Désabonnement des offres depuis un e-mail, sans connexion. Lien signé, confirmation par un bouton                                                                                                                                                                                                                                                                            |
| `/sign/{id}?t=`                   | Contrat à signer depuis l'e-mail, sans compte (lien signé, D34) ; mauvais lien = 404                                                                                                                                                                                                                                                                                         |
| `/documents/invoice/{id}?t=`      | Facture du partenaire SAV depuis son e-mail (lien signé, D34), à imprimer ou enregistrer en PDF                                                                                                                                                                                                                                                                              |
| `/legal`                          | Mentions légales                                                                                                                                                                                                                                                                                                                                                             |
| `/terms`                          | Conditions générales de location (version en vigueur)                                                                                                                                                                                                                                                                                                                        |
| `/maintenance`                    | Page « Site en maintenance », affichée à la place des pages publiques et de l'espace client quand un compte développeur l'active (réponse 503)                                                                                                                                                                                                                               |
| `/developer`                      | Espace développeur (rôle DEVELOPER, qui a aussi tout l'admin) : mode maintenance (seul à pouvoir le basculer), données de test (marquer un client, un véhicule ou une réservation, puis le supprimer avec tout ce qui s'y rattache, D48), tous les signalements, état et réponse. Uniquement par le VPN, connexion automatique (`/api/auth/vpn-sign-in`, `deploy/Caddyfile`) |
| `/privacy`                        | Politique de confidentialité                                                                                                                                                                                                                                                                                                                                                 |
| `/account-deleted`                | Confirmation affichée après suppression d'un compte                                                                                                                                                                                                                                                                                                                          |
| `/sign-in`                        | Connexion (e-mail et mot de passe, ou Google). En développement : comptes de test en un clic                                                                                                                                                                                                                                                                                 |
| `/sign-up`                        | Création de compte                                                                                                                                                                                                                                                                                                                                                           |
| `/forgot-password`                | Demande de lien pour changer de mot de passe                                                                                                                                                                                                                                                                                                                                 |
| `/reset-password`                 | Choix d'un nouveau mot de passe (lien reçu par e-mail)                                                                                                                                                                                                                                                                                                                       |
| `/two-factor`                     | Deuxième étape de connexion : code d'appli ou code de secours (comptes avec double authentification)                                                                                                                                                                                                                                                                         |
| `/book/{vehicleId}?start=…&end=…` | Récapitulatif avant commande. **Visiteur : réserve sans compte** (coordonnées + permis, compte créé sans mot de passe, réservation gardée 1 h jusqu'au clic sur le lien reçu) ou se connecte, ramené ici avec ses dates                                                                                                                                                      |
| `/book/received`                  | Après une réservation sans compte : confirmer par e-mail, puis se connecter                                                                                                                                                                                                                                                                                                  |
| `/book/confirm/[id]`              | Lien reçu par e-mail après une réservation sans compte (D37) : un bouton confirme la réservation                                                                                                                                                                                                                                                                             |
| `/help`                           | Aide (visiteurs et clients) : recherche dans les questions et réponses, sommaire par thème, réserver, compte, contrat, départ et retour                                                                                                                                                                                                                                      |

## 2. Routes client (connecté)

Ces pages demandent d'être connecté. Elles ne montrent que les données du client connecté.

| Route                             | Contenu                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/book/{vehicleId}?start=…&end=…` | Récapitulatif précontractuel (options du véhicule à cocher, total TTC, caution, franchise du véhicule, paiement au comptoir, annulation, pas de rétractation, loueur et médiateur, lien vers les mentions légales), adresse e-mail confirmée (sinon bouton « Renvoyer l'e-mail »), vérification du conducteur, case CGL, bouton « Commander » |
| `/account`                        | Accueil de l'espace client (barre latérale : locations ; profil, sécurité et documents dans le menu profil en haut à droite)                                                                                                                                                                                                                  |
| `/account/bookings`               | Mes réservations : statut, montant, note du véhicule après une location terminée                                                                                                                                                                                                                                                              |
| `/account/bookings/{id}`          | Détail d'une réservation : demande d'une offre parue depuis, états des lieux, contrat, facture                                                                                                                                                                                                                                                |
| `/account/bookings/{id}/contract` | Contrat figé à la commande, CGL acceptées comprises, imprimable                                                                                                                                                                                                                                                                               |
| `/account/invoices/{id}`          | Facture ou avoir, imprimable                                                                                                                                                                                                                                                                                                                  |
| `/account/documents`              | Fiche conducteur : téléphone, date de naissance, adresse, permis (numéro, dates). Statut de vérification du permis                                                                                                                                                                                                                            |
| `/account/profile`                | Nom, e-mail, changement d'e-mail (lien à l'ancienne puis à la nouvelle adresse), confirmation de l'adresse e-mail, newsletter, téléchargement de ses données, suppression du compte                                                                                                                                                           |
| `/account/security`               | Changer le mot de passe (déconnecte les autres appareils, e-mail d'alerte) ou en choisir un ; clés d'accès (passkeys : ajouter, supprimer) ; double authentification par application ou par code e-mail : activer, désactiver, régénérer les codes de secours                                                                                 |

## 3. Routes admin (personnel)

Ces pages demandent le rôle `ADMIN`. Chaque consultation de données sensibles et chaque modification est inscrite dans le journal d'audit.

| Route                                   | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin`                                | Tableau de bord en onglets : Général (chiffres de la flotte et de l'activité, 3 urgences, prochaines tâches, véhicules à surveiller), Aujourd'hui (départs, retours, garage en colonnes ; prochains jours ; flux Google Agenda), À traiter (retards, demandes d'annulation et de prolongation), Flotte (à remettre en service, immobilisés, contrôle technique, révision, assurance ; droit Flotte)                                                                                                                               |
| `/admin/vehicles`                       | Liste des véhicules, ceux à problème en tête : état (en location et retour prévu, en attente, garage, CT, indisponible, HS, masqué, disponible, D49), pastilles « À surveiller » (retour en retard, dégât majeur ou à réparer, contrôle technique, révision, assurance) et leur total ; filtres (recherche, catégorie, énergie, boîte, actif/masqué, dégâts en cours)                                                                                                                                                             |
| `/admin/vehicles/new`                   | Ajouter un véhicule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/admin/vehicles/{id}`                  | Fiche véhicule en onglets (`?tab=`, D52) : Aperçu (entretien, assurance ; supprimer (jamais loué) ou retirer de la flotte (déjà loué, gardé pour ses documents), et le remettre), Agenda (calendrier du mois, rendez-vous ; `?block=1` ou `?month=` l'ouvrent), Dégâts (en cours, réparations, historique), Prix et options (tarif modifiable sur place, remises du véhicule et création d'une remise pour lui seul (droit Remises), options D47), États des lieux, Papiers                                                       |
| `/admin/vehicles/{id}/edit`             | Modifier un véhicule (prix, caution, photo, actif/masqué…)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/admin/vehicles/options`               | Catalogue des options de location (D47, droit Flotte) : options communes (siège bébé…) avec nom, description et prix par jour, activées ensuite véhicule par véhicule ; les options propres à une voiture et l'activation se règlent sur sa fiche (onglet « Prix et options »)                                                                                                                                                                                                                                                    |
| `/admin/planning`                       | Planning de la flotte sur 7, 14 ou 31 jours ; recherche (marque, modèle, plaque) et catégorie ; vues rapides avec leur nombre : tous, occupés, libres, en attente de caution, au garage ; bouton « Afficher les remises » (remises en vigueur sur la période et remise maximale par véhicule)                                                                                                                                                                                                                                     |
| `/admin/discounts`                      | Remises en trois onglets : en cours (et demandes des clients), créer (formulaire guidé : pourcentage, véhicule ou catégorie, client, durée (dès, jusqu'à, entre, exactement), dates de départ (période, jours précis, jours de la semaine), **automatique ou par code promo**), terminées et désactivées                                                                                                                                                                                                                          |
| `/admin/bookings`                       | Liste des réservations, avec filtres (recherche, statut, période)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/admin/bookings/new`                   | Réservation prise par l'agence (comptoir, téléphone). Type choisi en haut de page et gardé à chaque étape : réservation simple, SAV (véhicule de courtoisie, D34) ou déjà en cours (contrat papier, D28). Client cherché par e-mail, nom ou téléphone, création de son compte (e-mail facultatif), fiche conducteur, véhicule, dates, prix calculé aussitôt (sans bouton), prix par jour convenu pour cette réservation avec son motif (D31), récapitulatif ; « déjà en cours » : relevés de l'état des lieux papier              |
| `/admin/bookings/{id}`                  | Détail d'une réservation : caution (autoriser sur place, libérer, retenir ; la caution déposée confirme la réservation), encaissement et facture, annuler avec motif, états des lieux de départ et de retour, dégâts au retour, contrat, factures, documents numérisés (contrat signé sur papier ; factures papier avec le droit Paiements)                                                                                                                                                                                       |
| `/admin/bookings/{id}/contract`         | Contrat figé de la réservation ; ajout d'avenants numérotés (conducteur additionnel, lieux, clause) tant qu'elle est en cours ; signature dessinée de l'agence puis, au choix, lien au client par e-mail ou signature sur place                                                                                                                                                                                                                                                                                                   |
| `/admin/bookings/{id}/contract/on-site` | Plein écran pour faire signer le client sur l'appareil de l'agence : nom, prénom, case, signature dessinée ; le membre de l'équipe est gardé comme témoin                                                                                                                                                                                                                                                                                                                                                                         |
| `/admin/users`                          | Onglets : Équipe (membres, rôle, droits ; « Personnaliser les droits » ; rôles de l'équipe et « Créer un rôle », propriétaire seul) et Clients (recherche, fiche client ; droit Clients). Développeur : gérer le compte d'un membre (nom, e-mail, grade, mot de passe, double authentification) ; supprimer un client à l'adresse non vérifiée, ou programmer la suppression d'un client vérifié (e-mail de prévenance, effective 48 h après, annulable), ou la faire tout de suite après confirmation (e-mail une fois supprimé) |
| `/admin/users/{id}`                     | Fiche client (droit Clients) : coordonnées, conducteur, statut du permis (jamais son numéro), réservations. Consultation inscrite au journal                                                                                                                                                                                                                                                                                                                                                                                      |
| `/admin/verifications`                  | Hors du menu (D32 : le permis se valide d'un bouton dans la réservation). `?user=` : le permis d'un seul client (lien depuis sa fiche). Onglets : permis à vérifier (valider, refuser avec motif) et dernières vérifications                                                                                                                                                                                                                                                                                                      |
| `/admin/drivers`                        | Recherche ANTAI : qui conduisait tel véhicule à telle date et heure                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/admin/payments`                       | Factures et avoirs, avec filtres. Export CSV pour le comptable                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/admin/partner`                        | Partenaire SAV (Citroën, D34, droit Paiements) : raison sociale, adresse, TVA, e-mail de facturation, tarif SAV par jour                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/admin/sav`                            | Onglet SAV (D40, droit Réservations) : véhicules de courtoisie par étape (bon de commande à valider, prêts, chez le client, réceptionnés), scan du bon de commande (numéro et immatriculation lus sur la photo), lien vers l'état des lieux de retour qui vaut réception et envoie la facture au partenaire                                                                                                                                                                                                                       |
| `/admin/calendar`                       | Planning dans Google Agenda (D43, menu du profil) : un membre de l'équipe demande l'accès avec son adresse Google ; le propriétaire accepte (lecture, ou lecture et ajout), refuse, retire un accès ou ajoute une personne                                                                                                                                                                                                                                                                                                        |
| `/admin/delivery`                       | Prix de livraison (D38, droit Paiements) : prix au km aller-retour et forfait par trajet, avec un exemple                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/admin/invoices/{id}`                  | Facture ou avoir, imprimable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/admin/tutorial`                       | Visites guidées (tout le personnel) : journée type au comptoir, réservations, incidents, gestion ; bulles sur les vrais écrans, sans rien modifier ; étapes limitées aux droits                                                                                                                                                                                                                                                                                                                                                   |
| `/admin/help`                           | Guide de l'agence : recherche dans les questions et réponses, sommaire par thème                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/admin/updates`                        | Nouveautés (tout le personnel) : notes de mise à jour du site, écrites dans `messages/<locale>.json` (`Changelog.entries`), la plus récente en premier                                                                                                                                                                                                                                                                                                                                                                            |
| `/admin/emails`                         | Textes des e-mails envoyés aux clients (droit Juridique) : un onglet par thème (`?tab=`), « Modifié » quand un texte diffère de l'origine                                                                                                                                                                                                                                                                                                                                                                                         |
| `/admin/emails/{e-mail}?lang=`          | Un e-mail dans une langue : textes (valeurs possibles, remise à l'origine) et aperçu de ce que reçoit le client, envoi d'un test à son adresse                                                                                                                                                                                                                                                                                                                                                                                    |
| `/admin/legal`                          | Documents juridiques (droit Juridique) : mentions légales (formulaire), CGL en vigueur et historique des versions, signature de Locali (dessinée par le propriétaire, apposée sur les contrats signés pour l’agence)                                                                                                                                                                                                                                                                                                              |
| `/admin/legal/terms`                    | Nouvelle version des CGL : texte FR et EN pré-rempli avec la version en vigueur, numéro, provisoire ou non ; publiée aussitôt                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/admin/support`                        | Signaler un problème (toute l'équipe) : page concernée choisie dans la liste (dernière page ouverte proposée d'abord) ou saisie, suivi de ses signalements et de la réponse du développeur                                                                                                                                                                                                                                                                                                                                        |
| `/admin/audit`                          | Journal d'audit : qui a fait ou consulté quoi, avec filtres (dates, action, auteur)                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 4. Routes API

Ce ne sont pas des pages : elles sont appelées par l'application, un navigateur ou un service externe.

| Route                             | Qui                                                     | Rôle                                                                                                                         |
| --------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `/api/auth/*`                     | Tout le monde                                           | Connexion, inscription, déconnexion, mot de passe, Google, double authentification (Better Auth)                             |
| `/api/vehicles/{id}/availability` | Tout le monde                                           | Véhicule libre ou non sur des dates (`?start=&startTime=&end=&endTime=`), pour la simulation                                 |
| `/api/health`                     | Contrôle de santé du conteneur                          | « ok » quand l'app et la base répondent (`docker-compose.prod.yml`)                                                          |
| `/api/newsletter/unsubscribe`     | Clients de messagerie (lien signé)                      | Désabonnement en un clic (`POST`, en-tête `List-Unsubscribe-Post`)                                                           |
| `/api/address?q=`                 | Utilisateur connecté                                    | Suggestions d'adresses (Base Adresse Nationale, IGN) pour la fiche conducteur ; liste vide en cas d'erreur                   |
| `/api/address/communes?kind=&q=`  | Utilisateur connecté                                    | Code postal et ville de la fiche conducteur (geo.api.gouv.fr), dès 3 chiffres (« 974 ») ou 2 lettres ; La Réunion en premier |
| `/api/scans/{id}`                 | Personnel avec le droit Flotte                          | PDF d'un papier du véhicule (facture fournisseur, carte grise, PV…, D35), jamais mis en cache                                |
| `/api/vehicle-photos/{nom}`       | Tout le monde                                           | Photo publique d'un véhicule, lue uniquement dans le préfixe `vehicles/` du bucket                                           |
| `/api/photos/{id}`                | Admin, ou client propriétaire de la réservation         | Sert une photo d'état des lieux, de dégât ou de réparation depuis le stockage privé                                          |
| `/api/account/export`             | Client connecté (sinon 401)                             | Ses propres données en JSON (droits d'accès et de portabilité)                                                               |
| `/api/admin/invoices`             | Admin (sinon 401 ou 404)                                | Export CSV des factures (`?from=&to=`)                                                                                       |
| `/api/calendar/{jeton}.ics`       | Google Agenda (adresse secrète, `CALENDAR_FEED_SECRET`) | Flux iCalendar de la flotte, sans nom de client                                                                              |
| `/api/stripe/webhook`             | Stripe (signature vérifiée)                             | Caution bloquée ou libérée (`docs/payments.md`)                                                                              |
| `/api/cron/purge`                 | Planificateur de l'hébergeur, avec `CRON_SECRET`        | Purge quotidienne des données arrivées au bout de leur durée de conservation (`POST`, `?dryRun=1`)                           |
| `/api/cron/bookings`              | Planificateur de l'hébergeur, avec `CRON_SECRET`        | Toutes les 15 min : libère les réservations caduques et prévient les clients (`POST`, `docs/payments.md`)                    |

## 5. Ce que chaque rôle peut faire

### Visiteur

- Parcourir la flotte et filtrer par énergie, catégorie, boîte.
- Choisir des dates (accueil, liste ou fiche d'une voiture) et voir les voitures libres. Sur la fiche, le détail du prix et la disponibilité se mettent à jour à chaque changement de date ou d'heure.
- Lire les mentions légales, les CGL et la politique de confidentialité.
- Changer de langue (FR/EN) et de thème (clair/sombre).
- Créer un compte, se connecter (e-mail ou Google), demander un nouveau mot de passe.
- **Ne peut pas** réserver : le bouton Réserver passe par la connexion.

### Client

Le client peut tout ce que peut le visiteur, plus :

**Réserver**

- Commander une voiture libre : récapitulatif, case CGL, bouton « Commander avec obligation de paiement ».
- Recevoir l'e-mail de confirmation.
- La réservation reste « en attente de confirmation » jusqu'au paiement au comptoir, confirmé par l'agence.
- Refus automatique si :
  - le créneau est pris (réservation ou rendez-vous) ;
  - la fiche conducteur est incomplète ;
  - le conducteur a moins de 22 ans ou moins de 3 ans de permis ;
  - le permis expire avant le retour.

**Demander une offre parue après sa réservation**

- Sur une réservation en attente, jusqu'à 14 jours avant le départ (`RENTAL_POLICY.offerRequestDaysBeforeStart`), demander une offre plus avantageuse. Une seule demande à la fois ; une offre refusée ne se redemande pas.
- L'agence accepte ou refuse, le client reçoit la réponse par e-mail. Ce n'est pas un droit de rétractation : la réservation reste valable dans tous les cas.

**Newsletter des offres**

- S'abonner ou se désabonner depuis `/account/profile`. Jamais d'abonnement automatique : c'est l'action du client qui vaut accord, sa date est conservée. Réservé aux comptes, envoi aux adresses confirmées uniquement.

**Demander l'annulation**

- Sur une réservation en attente ou confirmée, avant la remise des clés : une demande avec un message facultatif (`CancellationRequest`). Possible seulement jusqu'à 24 h avant le départ : l'annulation est alors de droit (CGL art. 11), l'agence l'enregistre sans pouvoir la refuser (annulation habituelle, motif « Annulation demandée par le client ») ; le client est prévenu par e-mail. Les anciennes demandes refusées restent affichées. Le remboursement éventuel est fait par l'agence, hors de l'application.

**Prolonger sa location**

- Demander une nouvelle date de retour, avant le retour prévu : acceptée tout de suite si le véhicule est libre, confirmation par e-mail. Payer en ligne le supplément d'une prolongation décidée après la récupération du véhicule.

**Caution et contrat**

- Bloquer sa caution en ligne, à partir de 5 jours avant le départ.
- Signer son contrat en ligne (`/account/bookings/{id}/contract`).

**Suivre ses locations**

- Voir ses réservations et leur statut.
- Consulter et imprimer le contrat et la facture (ou l'avoir) de chacune.
- Voir les états des lieux de départ et de retour, avec leurs photos.
- Noter le véhicule (1 à 5 étoiles) une fois la location terminée.

**Gérer son compte**

- Remplir sa fiche conducteur et son permis. Changer de permis remet la vérification de l'agence à zéro.
- Confirmer son adresse e-mail, renvoyer l'e-mail de confirmation.
- Activer la double authentification (facultative pour un client).
- Supprimer son compte. C'est refusé s'il a une réservation en cours ou à venir. Avec des locations passées, le compte est anonymisé et les documents légaux sont conservés.

**Ce qu'il reçoit par e-mail**

Confirmation d'inscription, réservation reçue, réservation confirmée, réservation annulée par l'agence (avec le motif), permis refusé (avec le motif), changement de mot de passe, compte supprimé.

### Admin

L'admin peut tout ce que peut le client, plus :

**Flotte**

- Envoyer la photo d'un véhicule (réduite automatiquement), la remplacer ou la retirer.
- Ajouter, modifier, masquer un véhicule (masquer remplace la suppression : l'historique est gardé).
- Poser ou supprimer des rendez-vous : contrôle technique, assurance, entretien, garage, autre. Un rendez-vous bloque la réservation du véhicule. Il est refusé s'il tombe sur une réservation existante.
- Voir le calendrier d'un véhicule et le planning de toute la flotte.
- Suivre le contrôle technique et les révisions (tous les 10 000 km par défaut), avec alertes sur le tableau de bord. Prix conseillé selon la catégorie et l'âge, indicatif.
- Signaler un dégât, enregistrer une réparation (avec les dégâts qu'elle répare), avec photos.

**Remises**

- Créer une remise de 1 à 90 %, pour toute la flotte, une catégorie ou un véhicule, un client précis (par son e-mail) ou tous, une durée (minimum, maximum ou exacte) et des dates de départ facultatives. Ces critères se combinent. Une remise personnelle n'est vue que par son client. Elle s'applique seule aux nouvelles commandes ; les remises ne se cumulent pas, la meilleure pour le client est retenue.
- Désactiver ou réactiver une remise. Les réservations passées gardent leur prix : la remise est copiée sur la réservation, le contrat et la facture.
- Annoncer une remise aux abonnés (bouton sur `/admin/discounts`, une seule fois par remise). Une remise personnelle n'est annoncée qu'à son client, s'il est abonné. Rien ne part automatiquement.
- Accepter ou refuser les demandes des clients qui ont déjà réservé (`/admin/discounts`). Accepter change le prix de la réservation, et le contrat affiche un avenant. Une réservation ne peut pas être confirmée tant qu'une demande attend une réponse.

**Réservations**

- Prendre une réservation pour un client, au comptoir ou au téléphone. Sans compte, l'agence le crée et le client choisit son mot de passe par e-mail. L'acceptation des CGL est déclarée au nom de la personne de l'agence, et le contrat le mentionne.
- Prolonger une location ou répondre à une demande de prolongation ; encaisser le supplément quand la voiture est déjà sortie.
- Choisir l'état d'un véhicule (D49) : Disponible, En attente (après un retour), Garage, CT, Indisponible, HS ; hors de « Disponible », il n'est plus proposé.
- Autoriser la caution sur place, libérer ou retenir une caution bloquée en ligne.
- Encaisser le total à la récupération du véhicule (carte, espèces, chèque, virement) : cela enregistre le paiement et émet la facture. Pas de remise des clés avant.
- Signer le contrat pour l'agence (signature dessinée) puis l'envoyer au client par e-mail ou le faire signer sur place sur le téléphone (`/admin/bookings/{id}/contract/on-site`) ; y ajouter un avenant (`/admin/bookings/{id}/contract`) : le client et l'agence signent alors à nouveau.
- Enregistrer les demandes d'annulation des clients (de droit, jamais refusées) : encadré sur la réservation et ligne dans « À traiter en priorité » du tableau de bord.
- Annuler une réservation, avec un motif obligatoire et un e-mail au client. Si elle était facturée, un avoir est émis. L'annulation est impossible une fois les clés remises.
- Faire l'état des lieux de départ : kilométrage, carburant, photos, case « original du permis contrôlé » obligatoire. Il est refusé si le permis du client n'est pas validé.
- Faire l'état des lieux de retour, ce qui clôt la location, et signaler les dégâts constatés.

**Clients et personnel**

- Valider un permis (la date et l'auteur sont enregistrés) ou le refuser avec un motif (le numéro est effacé et le client prévenu).
- Donner ou retirer le rôle admin à un autre compte, jamais à soi-même.
- Propriétaire : créer des rôles d'équipe (nom et domaines ouverts), les attribuer, les modifier pour tous leurs membres à la fois ; un rôle attribué ne se supprime pas.
- Retrouver le conducteur d'un véhicule à une date donnée, pour la désignation ANTAI.

**Comptabilité et contrôle**

- Consulter et imprimer les factures et avoirs, les exporter en CSV.
- Consulter le journal d'audit.

**Obligatoire en production** : la double authentification. Avec Google, le code de la double authentification est demandé comme après une connexion par e-mail.

### Hors application

Ces opérations ne passent par aucune page :

- **Purge des données** : `npm run purge` (ou `npm run purge:dry` pour simuler), ou un appel quotidien à `/api/cron/purge` par l'hébergeur.
- **Propriétaire** : `admin@example.com` du seed en développement. En production : `npm run make-owner -- <e-mail>` sur le serveur (`docs/deploy-ovh.md` §6), puis il nomme les admins et coche leurs droits depuis `/admin/users`.
