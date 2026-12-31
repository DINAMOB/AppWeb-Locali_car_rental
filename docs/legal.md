# Locali — Obligations légales

Version du 8 octobre 2026. Version en ligne (à jour) : https://claude.ai/code/artifact/e5c10c86-3cfe-4979-867a-934ea939d424

**Avant d'ouvrir au public, Locali doit publier quatre documents (mentions légales, CGL, politique de confidentialité, politique cookies) et encadrer strictement les données de permis de conduire.** Le permis est la donnée la plus sensible de l'application : il faut en collecter le minimum, le protéger fortement et le supprimer tôt.

Ce document est une liste de travail technique, pas un avis juridique. Les textes des CGL et de la politique de confidentialité doivent être relus par un avocat ou un juriste avant le lancement. Le droit applicable est le droit français et européen (La Réunion est un département français).

## 1. Mentions légales du site

Une page « Mentions légales » accessible depuis toutes les pages (pied de page). Une identification incomplète est punie jusqu'à 1 an d'emprisonnement et 75 000 € d'amende ([Service-Public](https://entreprendre.service-public.gouv.fr/vosdroits/F31228)).

| Mention                                         | Exemple pour Locali                        | Source de l'info          |
| ----------------------------------------------- | ------------------------------------------ | ------------------------- |
| Dénomination, forme juridique, adresse du siège | Locali SAS, adresse à La Réunion           | Statuts                   |
| Mention « EI » si entrepreneur individuel       | —                                          | Si EI ou micro-entreprise |
| Numéro RCS (ou SIREN)                           | RCS Saint-Denis 000 000 000                | Kbis                      |
| Capital social (société)                        | Capital de 1 000 €                         | Statuts                   |
| Numéro de TVA intracommunautaire                | FR00 000000000                             | Impôts                    |
| E-mail et téléphone de contact                  | contact@…                                  | —                         |
| Directeur de la publication                     | Nom du dirigeant                           | —                         |
| Hébergeur : nom, adresse, téléphone             | Google Cloud France, ou l'hébergeur du VPS | Contrat d'hébergement     |

Les valeurs de la 2e colonne sont des exemples à remplacer. Dans l'app : une page publique `/[locale]/legal`, traduite comme les autres.

## 2. Conditions générales de location (CGL)

Les CGL doivent être acceptées explicitement avant le paiement (case à cocher non pré-cochée) et leur version acceptée doit être conservée avec chaque réservation. Réservation prise par l'agence (D85) : pas de case, le client les accepte en signant le contrat, à faire avant la remise des clés.

**Contenu minimum**

- Prix TTC par jour, ce qui est inclus (kilométrage, assurance) et les frais supplémentaires (carburant, retard, nettoyage, conducteur additionnel).
- Caution : montant, mode (empreinte bancaire ou débit), délai de restitution, cas de retenue.
- Assurance : garanties incluses, **franchise** en cas de dommage ou de vol, options de rachat de franchise.
- Conditions du conducteur : âge minimum, ancienneté du permis, pièces à présenter à la remise des clés.
- État des lieux de départ et de retour, procédure en cas d'accident ou de panne.
- Amendes et infractions : désignation du conducteur à l'ANTAI et frais de gestion éventuels (voir section 5).
- Annulation et modification : délais et montants remboursés.
- Médiateur de la consommation : nom, coordonnées, site web.
- Droit applicable et juridiction.

**Pas de droit de rétractation de 14 jours.** Le code de la consommation (art. L221-28, 12°) exclut la location de voitures fournie à une date ou une période déterminée. Les CGL doivent l'indiquer clairement ; c'est la politique d'annulation de Locali qui s'applique à la place.

**Médiateur obligatoire.** Tout professionnel qui vend à des particuliers doit adhérer à un médiateur de la consommation référencé et le mentionner sur le site et dans les CGL (art. L612-1). Amende jusqu'à 15 000 € pour une société. Le choisir dans la liste officielle de la CECMC (site du ministère de l'Économie, rubrique « Médiation de la consommation ») en vérifiant qu'il couvre la location de véhicules.

**Lien vers la plateforme européenne RLL/ODR : ne plus le mettre.** La plateforme a été supprimée le 20 juillet 2025 ([règlement UE 2024/3228](https://eur-lex.europa.eu/eli/reg/2024/3228/oj/fra)) ; beaucoup de modèles de CGV la mentionnent encore.

## 3. Données personnelles et permis de conduire (RGPD)

Le permis de conduire est une donnée à caractère hautement personnel : c'est un des neuf critères de risque retenus par la CNIL. **Règle de conception pour Locali : conserver les informations du permis, pas l'image du permis.**

**Ce qu'on collecte sur le permis, et pourquoi**

| Donnée                                                   | Utilité                                                                           | Base légale                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Numéro, catégorie, date de délivrance, date d'expiration | Vérifier que le client peut conduire ; désigner le conducteur en cas d'infraction | Exécution du contrat ; obligation légale (désignation) |
| Date et auteur de la vérification                        | Prouver que la vérification a eu lieu                                             | Intérêt légitime                                       |

L'agence compare l'original avec le numéro saisi et le valide d'un bouton sur la réservation (D32). Depuis le 04/12/2026 (D41, remplace D33), l'équipe **peut** photographier le permis (recto et verso) et la pièce d'identité à la réservation : **facultatif**, jamais exigé pour louer, réservé au droit Réservations, rangé avec la réservation (stockage privé, `/api/scans/{id}`), supprimé **1 an après la fin de la location** par `purgeScans`. Le scan qui remplit les champs de l'étape « Client » et de l'étape « Permis » (D70) est lu dans le navigateur : la photo n'est ni envoyée ni conservée. Image du permis = critère de risque CNIL : à inscrire dans l'AIPD et le registre avant usage en production.

**Adresse** : pendant la saisie de la fiche conducteur, l'adresse tapée (seule, sans nom) est envoyée au service de géocodage de l'IGN (Base Adresse Nationale) pour proposer l'adresse exacte (D35).

**Données de permis** : jamais dans un e-mail, un log, une URL publique ou un export ; supprimées à la fin de la durée de conservation (section 4). Le contrat joint en PDF aux e-mails (D61) n'a ni numéro de permis, ni numéro de pièce d'identité, ni date de naissance ; le PDF complet n'est ouvert qu'au personnel ayant le droit Réservations (`/api/admin/documents`, journal d'audit) ; le droit Juridique seul n'ouvre que la version envoyée par e-mail, et les factures.

**Obligations de gestion**

- **Politique de confidentialité** distincte des CGL : responsable du traitement, finalités, bases légales, destinataires, durées, droits, réclamation CNIL.
- **Registre des traitements** (art. 30 RGPD) : une fiche par traitement (comptes clients, réservations, permis, paiements, prospection).
- **AIPD (analyse d'impact)** : la location de véhicules n'est pas sur la liste obligatoire de la CNIL. Elle devient obligatoire si deux critères sur neuf sont réunis ; le permis en remplit un. Une AIPD courte est **recommandée** pour documenter les choix.
- **Sous-traitants** : contrat de traitement (DPA) avec l'hébergeur, Stripe, le service d'e-mail, le stockage S3 des photos (`docs/storage.md`). Préférer un hébergement en région européenne ; documenter les transferts hors UE.
- **Droits des personnes** : accès, rectification, effacement, opposition, portabilité. Réponse sous un mois. Prévoir une adresse de contact dédiée et la suppression de compte dans l'app.
- **Violation de données** : notification à la CNIL sous 72 h ; information des clients si le risque est élevé (une fuite de permis l'est).

## 4. Durées de conservation

Chaque donnée a une date de fin ; l'app doit la supprimer ou l'anonymiser automatiquement (tâche planifiée). Les durées marquées « proposition » sont à valider avec le juriste.

| Donnée                                              | Durée                                                                                          | Fondement                                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Numéro, catégorie, dates du permis                  | Fin de la location + 1 an                                                                      | Délai pour recevoir et traiter un avis de contravention (proposition)                       |
| Compte client                                       | Tant que le compte est actif ; suppression après 3 ans sans activité                           | Référentiel CNIL gestion commerciale (proposition)                                          |
| Contrats de location, états des lieux               | 10 ans pour un contrat conclu en ligne de 120 € ou plus (C. conso L213-1, D213-1), 5 ans sinon | Prescription des litiges commerciaux                                                        |
| Factures et pièces comptables                       | 10 ans                                                                                         | Code de commerce, art. L123-22                                                              |
| Données de carte bancaire                           | Jamais stockées par Locali (Stripe) ; preuve 13 mois après débit, 15 mois en débit différé     | [CNIL, paiement à distance](https://www.cnil.fr/fr/le-paiement-distance-par-carte-bancaire) |
| Prospects (newsletter, devis non signés)            | 3 ans après le dernier contact                                                                 | Référentiel CNIL gestion commerciale                                                        |
| Journaux de connexion et de consultation des permis | 6 mois à 1 an                                                                                  | Recommandation CNIL sur la journalisation                                                   |
| Journal des e-mails envoyés (D60)                   | 1 an ; adresse effacée à la suppression du compte (sauf ancienne adresse, effacée à 1 an, D60) | Prouver l'envoi d'une confirmation ou d'un lien (proposition)                               |

Côté carte bancaire, Locali ne conserve que les identifiants Stripe (paiement, client). Le cryptogramme n'est jamais conservé, et garder une carte pour les prochaines locations exige une case à cocher explicite.

## 5. Obligations de loueur de véhicules

Ces obligations ne concernent pas le site lui-même, mais elles déterminent les données que l'app doit conserver.

| Obligation                                                                                                                | Ce que ça implique pour l'app                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Vérifier le permis du conducteur** avant de lui remettre le véhicule                                                    | Statut « permis vérifié » (date, auteur) obligatoire avant confirmation de la remise des clés ; contrôle de l'original à la remise |
| **Désigner le locataire** à l'ANTAI en cas d'infraction, dans les 45 jours suivant l'avis (code de la route, art. L121-6) | Retrouver qui conduisait quel véhicule à une date donnée : identité, adresse, numéro de permis, dates de location                  |
| **Assurance responsabilité civile** obligatoire pour chaque véhicule (code des assurances, art. L211-1)                   | Numéro de contrat et franchise par véhicule ; garanties affichées dans les CGL                                                     |
| **Contrat de location et états des lieux** signés                                                                         | PDF du contrat et états des lieux (photos, kilométrage, carburant) liés à la réservation                                           |
| **Facture** pour chaque location, conservée 10 ans                                                                        | Numérotation continue, mentions légales de facture, export comptable                                                               |

**Questions ouvertes**

- Un loueur peut-il vérifier en ligne la validité d'un permis auprès de l'administration ? Le service Verif Permis existe pour les employeurs ; son ouverture aux loueurs n'est pas confirmée. À vérifier auprès de France Titres (ex-ANTS).
- Facturation électronique et e-reporting (réforme 2026-2027) : calendrier et obligations pour les ventes aux particuliers à confirmer avec l'expert-comptable.
- Frais de gestion facturés au client pour une amende : possibles s'ils sont prévus dans les CGL ; montant à valider.

## 6. Cookies, paiement et accessibilité

**Cookies**

- Aujourd'hui, Locali n'utilise que des cookies indispensables (session de connexion, langue). Ils sont dispensés de consentement : **pas de bandeau nécessaire**, mais une page « Cookies » qui les liste.
- Dès l'ajout d'un outil de mesure d'audience, de publicité ou d'une vidéo intégrée : bandeau de consentement avec « Tout refuser » aussi visible que « Tout accepter », et aucun cookie déposé avant le choix.

**Paiement et caution (Stripe)**

- Stripe gère les données de carte (norme PCI DSS) et l'authentification forte 3-D Secure : Locali ne voit jamais le numéro de carte.
- Une empreinte bancaire classique (caution) ne reste valable que **7 jours** environ en ligne. Pour une location plus longue, Stripe propose une autorisation étendue jusqu'à **30 jours** pour la location de véhicules (Visa, Mastercard, Amex), réservée à la tarification IC+ ou sur demande ([Stripe](https://docs.stripe.com/payments/extended-authorization.md?platform=web&ui=stripe-hosted)).
- Les CGL doivent annoncer le montant bloqué et sa durée ; le libellé sur le relevé bancaire doit être clair pour éviter les contestations.

**Accessibilité numérique (European Accessibility Act)**

- En vigueur depuis le 28 juin 2025 pour le commerce électronique, qui inclut la réservation en ligne ([Mon Parcours Handicap](https://www.monparcourshandicap.gouv.fr/actualite/accessibilite-numerique-et-handicap-entree-en-vigueur-de-leaa)).
- Les micro-entreprises (moins de 10 salariés **et** chiffre d'affaires ou bilan d'au plus 2 M€) sont dispensées pour les services. Locali l'est probablement au lancement.
- Au-delà : amende jusqu'à 7 500 €, astreinte possible. Viser dès maintenant le niveau WCAG 2.1 AA coûte peu (contrastes, labels de formulaire, navigation clavier) et évite une refonte plus tard.

## 7. Todo liste

### Mise en cohérence du 16/12/2026 (CGL 0.4, D32 « tout au comptoir »)

- CGL art. 2 et 11 : réservation confirmée dès la commande, caution (empreinte) au comptoir à la remise du
  véhicule, plus de réservation « caduque » ni d'annulation automatique avec e-mail : après le délai de
  non-présentation, l'agence peut annuler. Limites en ligne : 3 réservations à venir, 60 jours, 12 mois
  (`RENTAL_POLICY`). Offre parue après la commande : geste commercial libre, plus de demande promise.
- Récapitulatif, devis et fiche réservation : la caution est décrite au comptoir seulement.
- E-mail « réservation reçue » : « l'agence peut annuler » après le délai de non-présentation.
- Politique de confidentialité : les notes `<todo>` ne s'affichent plus en production (toujours en développement).
- Version des CGL passée à **0.4**. Si une version a déjà été publiée depuis `/admin/legal/terms`, c'est elle
  qui s'applique : republier le nouveau texte depuis cette page.

### Mise en cohérence du 20/11/2026 (CGL 0.3, confidentialité, e-mail, récapitulatif)

Les textes décrivent désormais ce que fait le site. Fait :

- **Annulation** : demandée au moins 24 h avant le départ, elle est de droit (CGL art. 11) ; l'agence
  l'enregistre, le bouton « Refuser » a disparu (les anciennes demandes refusées restent affichées).
- **Caution et jeunes conducteurs** : plus de montants fixes (900/1 200 €, +1 000 €) ; la caution est celle
  du véhicule, affichée avant la commande, plus élevée pour un jeune conducteur si le véhicule l'accepte.
  Jeune conducteur = moins de 22 ans ou moins de 3 ans de permis, refusé sauf véhicule qui l'accepte, jamais
  avant 21 ans ou 1 an de permis (art. 1, contradiction 22 ans / majoration levée). Franchise : celle du
  véhicule, indiquée au contrat (art. 8), au lieu des montants fixes que l'app n'applique pas.
- **Mode de caution**, même formulation partout : empreinte en ligne quelques jours avant le départ quand
  l'agence le propose (Stripe), sinon au comptoir ; non débitée ; libérée après le retour. Plus de chèque.
- **Supprimé** : livraison payante, surclassement/déclassement, « réservation payée en totalité ».
- **Ajouté aux CGL** : réservation sans compte (lien à cliquer dans l'heure), 3 réservations en attente au
  plus, remises (non cumulées, date de départ, codes promo, offre parue après la commande = geste
  commercial jusqu'à 14 jours avant), prolongation (art. 12), contrat, signature électronique simple et
  avenants (art. 13), états des lieux, remise des clés et facture (art. 14). Données personnelles et
  litiges deviennent les articles 15 et 16.
- **Permis** : plus de « copies annexées » ; l'agence contrôle les originaux, seuls les numéros sont notés.
- **Confidentialité** : n° de pièce d'identité, conducteurs additionnels (art. 14 RGPD), demandes du client,
  compte créé par une réservation sans compte, Stripe (caution, prolongation), clés d'accès et double
  authentification, IP en mémoire pour limiter les tentatives, signalements du personnel, sauvegardes,
  suppression refusée tant qu'une réservation n'est pas clôturée, destinataires nommés (OVHcloud, Google
  Workspace, Stripe).
- **E-mail « réservation reçue »** (L221-13) : version des CGL acceptée et lien vers la page CGL du site (pas de PDF
  joint : le contrat envoyé à signer reprend leur texte intégral, c'est lui le support durable), identité du loueur,
  rappel annulation et non-présentation, médiateur s'il est renseigné.
- **Récapitulatif avant commande** (L111-1, L221-5) : loueur et téléphone, franchise du véhicule si
  renseignée, médiateur s'il est renseigné, lien vers les mentions légales.
- **Hébergeur** : téléphone d'OVH complet (+33 9 72 10 10 07) dans `deploy/env.production.example`
  (à recopier dans `.env.production` sur le serveur).
- Version des CGL passée à **0.3** (toujours provisoire). Si une version a déjà été publiée depuis
  `/admin/legal/terms`, c'est elle qui s'applique : republier le nouveau texte depuis cette page.

Reste ouvert :

- [ ] Relecture des CGL 0.3 et de la politique de confidentialité par un juriste (notamment : annulation
      de droit avec 30 % de frais, frais de non-présentation, signature électronique simple, preuve par
      les photos des états des lieux)
- [ ] Médiateur de la consommation (s'affichera seul sur le récapitulatif et l'e-mail une fois renseigné)
- [ ] Durée de conservation de la copie des sauvegardes hors du serveur, et des signalements du personnel
- [ ] Vérifier avec l'assureur les âges et anciennetés de permis (`RENTAL_POLICY`) et renseigner la
      franchise de chaque véhicule
- [ ] Signer les DPA avec OVHcloud, Google (Workspace) et Stripe
- [ ] Les montants de la grille (pénalités, frais, carrosserie) restent fixes dans les CGL : l'app ne les
      calcule pas, l'agence les applique

### Bloquant avant lancement : administratif et juridique

- [ ] Société immatriculée : Kbis, numéro de TVA, adresse du siège
- [ ] Assurance flotte avec responsabilité civile pour chaque véhicule ; noter les franchises
- [ ] Adhérer à un médiateur de la consommation référencé CECMC qui couvre la location de véhicules
- [ ] Faire rédiger ou relire les CGL par un juriste (caution, franchise, annulation, amendes, absence de rétractation)
- [ ] Faire relire la politique de confidentialité par un juriste
- [x] Trancher : conserver un scan du permis ou seulement ses informations ? Numéro seulement, plus de scan (D33)
- [ ] Valider les durées de conservation marquées « proposition » (section 4)
- [ ] Signer les contrats de traitement (DPA) : hébergeur, Stripe, service d'e-mail, stockage S3 des photos
- [ ] Rédiger le registre des traitements
- [ ] Rédiger une AIPD courte sur le traitement des permis
- [ ] Confirmer avec l'expert-comptable : mentions de facture, numérotation, e-reporting

### Bloquant avant lancement : dans l'application

- [x] Page Mentions légales (`/legal`), en FR et EN, remplie d'après le RNE (17/11/2026) et modifiable
      depuis `/admin/legal` (droit Juridique). Recopiée sur chaque nouveau contrat et facture.
      **Reste à remplir** : le médiateur de la consommation ; à vérifier : TVA (`FR47930838719`) et greffe
- [x] Page CGL (`/terms`) versionnée ; version acceptée enregistrée sur chaque réservation, et
      contrat figé à la commande (texte complet des CGL compris), imprimable par le client
      (`/account/bookings/<id>/contract`), conservé 10 ans. Texte : CGL de l'agence (articles 1 à 16),
      version 0.3 provisoire (voir « Mise en cohérence du 20/11/2026 » ci-dessous). Une nouvelle version se publie depuis `/admin/legal/terms` (FR et EN,
      numéro croissant) ; les anciennes restent en base (`TermsVersion`). Numéro de contrat
      `CTR-AAAA-000001`, continu par année. Toute modification après la commande est un avenant numéroté
      (`ContractAmendment`) ajouté à la suite du contrat, qui doit être signé à nouveau
- [x] Factures et avoirs : émis à la confirmation (avoir à l'annulation d'une réservation
      facturée), numérotation continue sans trou (`F-AAAA-000001`), TVA 8,5 %, pages imprimables,
      export CSV pour le comptable (`/admin/payments`). À faire valider par l'expert-comptable,
      ainsi que : faut-il un avoir total quand le client annule sans être remboursé ?
- [x] Case « J'accepte les CGL » non pré-cochée avant la commande (`/book/<véhicule>`), avec le
      récapitulatif précontractuel et le bouton « Commander avec obligation de paiement » (L221-14)
- [x] Page Politique de confidentialité (`/privacy`), avec une section cookies. Reste à trancher :
      faut-il une page Cookies séparée ? Vérifier la mention de la connexion avec Google (données
      reçues : nom, e-mail, photo de profil)
- [x] Liens vers ces pages dans le pied de page de toutes les pages
- [ ] Envoi du permis : bucket privé UE, URL signées courtes, accès ADMIN seulement
- [x] Journal des actions et consultations du personnel (`/admin/audit`, conservé 1 an) : rôles,
      permis, réservations, véhicules, recherches ANTAI, contrats, factures, export CSV ; jamais de
      numéro de permis dans le journal
- [x] Double authentification (appli TOTP) obligatoire pour les admins en production
      (`/account/security`) ; avec Google, le code est demandé comme après une connexion par e-mail.
      Exception décidée par le développeur, compte par compte, journalisée et visible de l'équipe (D29)
- [x] Photos du permis et de la pièce d'identité facultatives (D41, remplace D33), effacées 1 an après la location
- [ ] AIPD : ajouter les photos du permis et de la pièce d'identité (D41)
- [x] Statut « permis vérifié » requis avant la remise des clés : le client saisit son permis
      (numéro, dates de délivrance et d'expiration, `/account/documents`), un admin le valide
      (date et auteur enregistrés), un changement de permis remet la validation à zéro, l'âge,
      l'ancienneté et l'expiration sont contrôlés à la réservation, et l'état des lieux de départ
      exige la case « original du permis contrôlé ». La catégorie B est contrôlée sur l'original
- [x] Recherche « qui conduisait quel véhicule à telle date » pour la désignation ANTAI
      (`/admin/drivers`), à partir du conducteur copié sur chaque réservation
- [x] Suppression de compte par le client (`/account/profile`)
- [x] Newsletter des offres sur consentement (CPCE L34-5) : abonnement par le client lui-même, date
      conservée comme preuve, lien de désabonnement dans chaque e-mail, désabonnement en un clic
      (RFC 8058), effacée à la suppression du compte. À faire : la déclarer au registre des
      traitements, vérifier le prestataire d'envoi en masse
- [ ] E-mail de contact pour les demandes RGPD (à renseigner dans `messages/*.json`, Privacy)
- [x] Export de ses données par le client (droits d'accès et de portabilité) : fichier JSON depuis
      `/account/profile` (`/api/account/export`) ; sans mot de passe, jeton, identifiant interne ni
      nom du personnel
- [x] Assurance par véhicule (section 5) : assureur, n° de contrat, franchise et fin de validité sur la
      fiche du véhicule, recopiés sur le contrat (sauf la date) ; alerte 30 jours avant l'échéance ;
      pas de remise des clés si l'assurance se termine avant le retour prévu
- [x] Aucun permis ni donnée sensible dans les logs et les e-mails (vérifié le 12/11/2026). Reste :
      les recherches du back-office passent l'e-mail ou le nom du client dans l'URL (`?q=`, `?email=`) ;
      au déploiement, ne pas conserver les paramètres d'URL dans les journaux d'accès de l'hébergeur.
      L'e-mail de refus de permis est coupé (D32) : le motif libre reste dans le back-office, ne jamais y
      recopier le numéro
- [x] États des lieux de départ et de retour (kilométrage, carburant, photos) liés à la réservation,
      consultables par le client dans son espace (`/account/bookings/<id>`), signés par lui sur place ou depuis son
      compte (D68, facultatif ; mêmes preuves que le contrat). Signature électronique simple du contrat par le client et l'agence (nom et prénom, signature dessinée, date, IP, empreinte
      du document ; signée sur place : nom du membre de l'équipe témoin). Niveau de signature à valider avec le juriste. Consigne : photographier le véhicule, pas les
      personnes ni l'intérieur personnel du client

### Après le lancement

- [x] Purge selon les durées de conservation (`src/lib/retention.ts`), photos d'états des lieux
      comprises (objet du bucket supprimé avant la ligne) : `POST /api/cron/purge` avec `CRON_SECRET`,
      ou `npm run purge`. Déclencheur quotidien : tâche cron sur le VPS ([docs/deploy-ovh.md](deploy-ovh.md) §7). À trancher
      avec le juriste : le contrat figé garde le numéro de permis 10 ans, la règle permis dit 1 an ;
      prévenir le client avant la suppression d'un compte inactif (recommandation CNIL)
- [ ] Procédure écrite en cas de fuite de données (notification CNIL sous 72 h)
- [ ] Autorisation étendue Stripe pour les cautions des locations de plus de 7 jours
- [ ] Bandeau cookies si ajout d'un outil d'audience ou de publicité
- [ ] Audit d'accessibilité WCAG 2.1 AA (obligatoire au-delà du seuil micro-entreprise)
- [ ] Revue annuelle de ce document

## Sources

- [Service-Public Entreprendre : mentions obligatoires d'un site internet](https://entreprendre.service-public.gouv.fr/vosdroits/F31228)
- [Règlement (UE) 2024/3228 abrogeant la plateforme RLL/ODR](https://eur-lex.europa.eu/eli/reg/2024/3228/oj/fra)
- [CNIL : ce qu'il faut savoir sur l'AIPD](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd)
- [CNIL : le paiement à distance par carte bancaire](https://www.cnil.fr/fr/le-paiement-distance-par-carte-bancaire)
- [Mon Parcours Handicap : entrée en vigueur de l'EAA](https://www.monparcourshandicap.gouv.fr/actualite/accessibilite-numerique-et-handicap-entree-en-vigueur-de-leaa)
- [Stripe : autorisations étendues](https://docs.stripe.com/payments/extended-authorization.md?platform=web&ui=stripe-hosted)
- [Stripe : durée de validité d'une empreinte bancaire](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method)

Articles cités sans lien (à relire sur Légifrance) : code de la consommation L221-28 et L612-1 ; code de la route L121-6 ; code des assurances L211-1 ; code de commerce L123-22.
