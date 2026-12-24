# Charte graphique Locali

Référence pour toute personne qui touche à l'interface (développeur, designer, assistant IA).
Les valeurs font foi dans [`src/app/globals.css`](../src/app/globals.css) ; ce document explique
**quoi utiliser et pourquoi**. Les formes récurrentes (bouton principal, étiquette, lien du
menu) sont dans [`src/components/ui.ts`](../src/components/ui.ts).

Système repris de l'ancienne application Apps Script (et du site vitrine) : blanc franc, encre,
un seul orange. Filets plutôt que boîtes, peu d'arrondis, ombres douces. Réunion du 4 décembre 2026
(D42) : palette rendue sobre (gris froids, orange en aplat, plus de mangue ni de dégradé) et codes
couleur d'état distincts dans le back-office.

**Univers « Plein phare » (décembre 2026)** : le site prend la structure d'un showroom de loueur
premium (branche `UX`) dans la palette sobre de D42 : en-tête et pied de page encre, grande photo
pleine largeur avec le panneau de recherche blanc posé dessus, titres en capitales condensées très
grasses (Barlow Condensed), cartes arrondies, boutons pleins orange, pastilles détourées et badges
inclinés. Ni mangue, ni crème, ni dégradé. Les règles détaillées et le contrat de direction sont dans
[`DESIGN.md`](../DESIGN.md) ; ce document reste la référence des couleurs et des contrastes.

## 1. Couleurs

### Palette

| Nom          | Hex       | Usage                                                 |
| ------------ | --------- | ----------------------------------------------------- |
| Encre        | `#1E2A36` | Texte, sélection, bandes sombres (hero, pied de page) |
| Brume        | `#F4F5F7` | Surfaces douces (tuiles, fond des photos)             |
| Argent       | `#E8EAED` | Texte et sélection en mode sombre                     |
| Orange       | `#F2641E` | Signature : boutons (texte encre), filets, focus      |
| Orange dense | `#B84C17` | Liens et texte orange sur blanc ou brume              |

Teintes techniques : `#5D666E` (texte secondaire), `#A3231A` (erreurs).

Codes d'état (états, planning, tuiles du tableau de bord) :

| État                              | Jeton     | Clair     | Sombre    |
| --------------------------------- | --------- | --------- | --------- |
| Disponible, sortie dans les temps | `success` | `#1F7A45` | `#6FCF97` |
| Confirmée, à venir                | `info`    | `#1F5FA8` | `#8AB4F8` |
| En attente, à prévoir             | `warning` | `#9A5B00` | `#F5C04F` |
| En retard, annulée, à traiter     | `danger`  | `#A3231A` | `#F28B82` |

En texte ou contour (`text-success`, `border-info`), en aplat avec `*-foreground`
(`bg-info text-info-foreground`), en fond léger (`bg-warning/10`, fond seulement, jamais sur le
texte). Le mot dit toujours l'état : la couleur ne fait que trier d'un coup d'œil.

Un état s'écrit **icône + mot de la couleur, sans pastille ni fond** (`PhaseBadge`, `VehicleStateBadge`,
`AlertPill`, `StatusBadge`). Sur le planning, la barre dit l'état par sa forme autant que par sa couleur :
pleine quand la voiture est réservée ou dehors (rouge en retard, encre en location, bleu confirmée),
détourée quand elle attend ou ne peut pas sortir (ambre en attente, gris au garage, rouge hors service).

### Rôles et jetons

Dans le code, on utilise **toujours le jeton sémantique**, jamais le hex ni `brand-*` :
changer une teinte se fait alors à un seul endroit.

| Rôle                                  | Jeton Tailwind                              | Clair                                                                        |
| ------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| Texte principal                       | `text-foreground` (par défaut)              | Encre                                                                        |
| Texte secondaire                      | `text-muted`                                | `#5D666E`                                                                    |
| Bouton principal                      | `BUTTON_PRIMARY` (`ui.ts`)                  | Orange, texte encre, en minuscules (`text-sm` gras) comme les autres boutons |
| Lien, étiquette d'accent              | `text-link`                                 | Orange dense                                                                 |
| Élément sélectionné (pastille active) | `bg-selected text-selected-foreground`      | Encre, texte blanc                                                           |
| Accent (filets, onglet actif, focus)  | `border-accent`, `bg-accent`                | Orange                                                                       |
| Surface douce                         | `bg-surface`                                | Brume                                                                        |
| Séparateurs                           | bordure par défaut (`border-line`)          | Encre à 16 %                                                                 |
| Contour de champ de saisie            | `border-field`                              | `#7D858D`                                                                    |
| Erreur                                | `text-danger`                               | `#A3231A`                                                                    |
| Bouton de suppression (plein)         | `bg-danger text-danger-foreground`          | Rouge, texte blanc                                                           |
| Bande sombre (hero, pied de page)     | `bg-inverse text-inverse-foreground`        | Encre, texte blanc                                                           |
| Texte secondaire / titre sur bande    | `text-inverse-muted`, `text-inverse-accent` | `#C0C3C7`, orange                                                            |

### Contrastes mesurés (WCAG)

Seuils : **4,5:1** pour le texte courant, **3:1** pour les gros titres et les contours d'éléments.

| Combinaison                   | Contraste       | Verdict                                               |
| ----------------------------- | --------------- | ----------------------------------------------------- |
| Encre sur blanc               | 14,6:1          | Tout texte                                            |
| Encre sur brume               | 13,4:1          | Tout texte                                            |
| `#5D666E` sur blanc / brume   | 5,9 / 5,4       | Texte secondaire                                      |
| Orange dense sur blanc        | 5,1:1           | Tout texte (liens)                                    |
| Orange dense sur brume        | 4,7:1           | Tout texte                                            |
| Encre sur orange              | 4,6:1           | Tout texte (boutons)                                  |
| Orange sur encre              | 4,6:1           | Tout texte (titres sur bande sombre)                  |
| Vert / bleu / ambre sur blanc | 5,4 / 6,4 / 5,4 | Tout texte (états)                                    |
| Vert / bleu / ambre sur brume | 4,9 / 5,9 / 5,0 | Tout texte (états)                                    |
| `#7D858D` sur blanc           | 3,7:1           | Contours uniquement, pas de texte                     |
| **Blanc sur orange**          | **3,2:1**       | **Interdit** (sauf texte > 32 px)                     |
| **Encre sur rouge `#A3231A`** | **2,0:1**       | **Interdit** : texte blanc (`text-danger-foreground`) |

### Règles

- ✅ Les boutons portent du texte **encre** (`text-primary-foreground`), jamais blanc.
- ✅ Tout est en aplats : plus de dégradé. L'orange reste la seule couleur de marque ; vert,
  bleu et ambre ne servent qu'aux états du back-office, jamais à décorer.
- ❌ Pas d'`opacity-*` pour éclaircir un texte : utiliser `text-muted`.
- ✅ Les états (sélectionné, actif) ne reposent jamais sur la couleur seule : aplat plein,
  graisse, bordure ou icône en plus, pour les daltoniens.
- ✅ Seule exception aux jetons : les **documents PDF** (contrat, facture, CGL, D61). Une page
  blanche imprimée, sans mode sombre : ses couleurs sont des valeurs fixes, écrites une seule
  fois (`PDF_ACCENTS` dans `src/lib/document-template.ts`, `PDF_COLORS` dans
  `src/server/pdf/styles.ts`). La pastille de couleur de `/admin/documents` montre cette valeur
  telle qu'imprimée. Si l'orange ou l'encre de la palette changent, les changer là aussi.

### Mode sombre

Trois choix pour le visiteur, via le bouton de l'en-tête : **automatique** (suit le
téléphone ou l'ordinateur, par défaut), **clair**, **sombre**. Le choix est gardé dans le
navigateur (`localStorage`). Les jetons sont les mêmes ; seules leurs valeurs changent
(`[data-theme="dark"]` dans `globals.css`) : un composant n'a jamais à prévoir deux couleurs.
L'application Apps Script n'avait pas de mode sombre : ces valeurs sont propres à Locali.

| Rôle             | Clair              | Sombre              | Contraste (sombre) |
| ---------------- | ------------------ | ------------------- | ------------------ |
| Fond             | blanc              | `#141C24`           | —                  |
| Texte            | encre              | argent `#E8EAED`    | 14:1               |
| Texte secondaire | `#5D666E`          | `#B3B6B8`           | 8,4:1              |
| Bouton principal | orange, encre      | orange, `#141C24`   | 5,4:1              |
| Lien             | orange dense       | orange              | 5,4:1              |
| Sélection        | encre, texte blanc | argent, texte encre | 12:1               |
| Surface          | brume              | encre               | texte 12:1         |
| États            | voir plus haut     | voir plus haut      | 8 à 10:1           |
| Erreur           | `#A3231A`          | `#F28B82`           | 7,2:1              |
| Texte sur rouge  | blanc (7,5:1)      | `#141C24`           | 7,6:1              |

## 2. Typographie

### Polices

| Usage                                                                   | Police                                        | Chargement                        |
| ----------------------------------------------------------------------- | --------------------------------------------- | --------------------------------- |
| Titres de page (`h1`), titres de section, prix, badges (`font-display`) | **Barlow Condensed** (700, 800), en capitales | `next/font/google`, auto-hébergée |
| Tout le reste (texte, étiquettes, petits titres)                        | **Poppins** (400, 500, 600)                   | `next/font/google`, auto-hébergée |
| Références `LOC-XXXXXX`, immatriculations                               | **Geist Mono**                                | `next/font/google`, auto-hébergée |

Poppins est la police libre la plus proche du tracé du logo. `next/font` télécharge les
polices au build et les sert depuis le site : aucune requête vers Google côté visiteur (pas de
cookie, rien à déclarer dans la politique de confidentialité).

### Échelle

| Élément                                  | Classes                                                     |
| ---------------------------------------- | ----------------------------------------------------------- |
| Titre de l'accueil (une fois)            | `text-[clamp(2.75rem,1.1rem+5.4vw,6.5rem)]`, bandeau orange |
| Titre de section, fiche véhicule         | `SectionHead` ou `text-[clamp(2rem,1.4rem+2.6vw,3.375rem)]` |
| Titre de page de résultats               | `SectionHead compact`                                       |
| Nom du véhicule (carte)                  | `font-display text-3xl`                                     |
| Prix                                     | `text-4xl` (carte) à `text-5xl` (fiche), `tabular-nums`     |
| Texte courant                            | taille par défaut (16 px)                                   |
| Texte d'appoint, tableaux                | `text-sm`                                                   |
| Étiquette (catégorie, intitulé de champ) | `LABEL` (`ui.ts`) : `text-sm`, graisse moyenne              |

Les `h1` sont en Barlow Condensed 800, en capitales (réglé dans `globals.css`) ; les autres
titres en Poppins 600, légèrement resserrés. Pas d'italique dans les titres : un `<em>` porte
`not-italic` et se distingue par la couleur.

### Règles

- Une seule taille de titre par niveau : ne pas inventer de `text-[22px]`.
- Aucun texte sous 14 px (`text-sm`) : pas de `text-xs`. Cible tactile : 44 px au moins.
- Montants, dates et heures passent par le formateur next-intl (`formatCents`, `format.dateTime`),
  jamais construits à la main.

## 3. Formes

| Jeton             | Valeur | Usage                                           |
| ----------------- | ------ | ----------------------------------------------- |
| `rounded-control` | 12 px  | Boutons, champs, petits éléments                |
| `rounded-card`    | 16 px  | Cartes véhicule, photos, panneau de recherche   |
| `rounded-panel`   | 24 px  | Grandes cartes de l'accueil, fenêtres           |
| `rounded-full`    | —      | Pastilles, boutons détourés, flèches            |
| `badge-slant`     | —      | Badge incliné détouré (horaires, numéros)       |
| `shadow-raised`   | forte  | Panneau de recherche, carte survolée, flottants |

- **Ouverture de section** (`SectionHead`) : petite étiquette grise, titre en Barlow
  Condensed, chapô.
- **Carte véhicule** (`VehicleCard`) : carte crème arrondie, catégorie, nom en capitales, la
  voiture posée sur le fond de la carte, caractéristiques en pastilles, prix en grand et flèche
  orange ronde. Ombre au survol. Toute la carte est cliquable.
- **Téléphone** : une barre encre remplace l'en-tête du site (`PhoneBar` : retour et titre), les longs
  formulaires avancent par étapes (`BookingFlow`, `InspectionFlow`) et l'action de l'étape reste en bas
  de l'écran (`PHONE_ACTION`) ; les filtres s'ouvrent dans une feuille (`Sheet`).
- **Bouton détouré** (`BUTTON_PILL`) : pastille bordée de la couleur du texte, sur les cartes
  sombres ou orange.
- **Lien d'action** (`ACTION_LINK`) : souligné, le trait se retire au survol.
- Les animations (soulèvement des cartes, défilement) sont coupées pour qui a demandé moins de
  mouvement (`motion-safe:`).
- Colonne de page : utilitaire `wrap` (88rem maximum, gouttière qui grandit avec l'écran).

## 4. Logo et images

| Fichier                                                       | Usage                            |
| ------------------------------------------------------------- | -------------------------------- |
| [`public/brand/logo.png`](../public/brand/logo.png) (94×80)   | Fonds clairs                     |
| [`public/brand/logo-dark.png`](../public/brand/logo-dark.png) | Fonds sombres (fond transparent) |
| [`public/brand/home-hero.jpg`](../public/brand/home-hero.jpg) | Photo du hero (licence Unsplash) |

- Toujours avec un texte alternatif traduit (`Nav.logoAlt`).
- L'en-tête affiche les deux logos ; `globals.css` (`.logo-on-light`, `.logo-on-dark`) montre
  celui qui convient au thème, dès le premier affichage.
- Une version **SVG** du logo serait préférable : nette à toutes les tailles, plus légère.

## Thèmes de saison

Décoration (D69 ; back-office : guirlande et chapeau seulement) : dessins de `public/brand/season/`, couleurs `--season-*`. Jamais pour un texte,
un état ou un bouton.
