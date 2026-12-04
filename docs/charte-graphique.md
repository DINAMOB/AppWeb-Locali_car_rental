# Charte graphique Locali

Référence pour toute personne qui touche à l'interface (développeur, designer, assistant IA).
Les valeurs font foi dans [`src/app/globals.css`](../src/app/globals.css) ; ce document explique
**quoi utiliser et pourquoi**. Les formes récurrentes (bouton principal, étiquette, lien du
menu) sont dans [`src/components/ui.ts`](../src/components/ui.ts).

Système repris de l'ancienne application Apps Script (et du site vitrine) : blanc franc, encre,
un seul orange. Filets plutôt que boîtes, peu d'arrondis.

**Univers « Plein phare » (novembre 2026)** : le site prend les codes d'un showroom de loueur
premium : en-tête et pied de page noirs, grande photo pleine largeur avec le panneau de recherche
blanc posé dessus, titre en capitales condensées très grasses sur un bandeau orange, cartes
arrondies, boutons pleins, pastilles détourées et badges inclinés. Les règles détaillées et le
contrat de direction sont dans [`DESIGN.md`](../DESIGN.md) ; ce document reste la référence des
couleurs et des contrastes.

## 1. Couleurs

### Palette

| Nom          | Hex       | Usage                                           |
| ------------ | --------- | ----------------------------------------------- |
| Encre        | `#1E2A36` | Texte, sélection, cartes sombres                |
| Crème        | `#F3F0E8` | Surfaces douces (tuiles, fond des photos)       |
| Orange       | `#F2641E` | Filets, onglet actif, focus (3,2:1 sur blanc)   |
| Orange clair | `#F5834B` | Signature : boutons, bandeau, carte de l'agence |
| Orange dense | `#B84C17` | Liens et texte orange sur blanc ou crème        |
| Mangue       | `#FBB117` | Fonds sombres ; survol des boutons orange       |
| Nuit         | `#0E141A` | En-tête et pied de page, dans les deux thèmes   |

Teintes techniques : `#5D666E` (texte secondaire), `#A3231A` (erreurs).

### Rôles et jetons

Dans le code, on utilise **toujours le jeton sémantique**, jamais le hex ni `brand-*` :
changer une teinte se fait alors à un seul endroit.

| Rôle                                  | Jeton Tailwind                              | Clair               |
| ------------------------------------- | ------------------------------------------- | ------------------- |
| Texte principal                       | `text-foreground` (par défaut)              | Encre               |
| Texte secondaire                      | `text-muted`                                | `#5D666E`           |
| Bouton principal                      | `BUTTON_PRIMARY` (`ui.ts`)                  | Orange, texte encre |
| Lien, étiquette d'accent              | `text-link`                                 | Orange dense        |
| Élément sélectionné (pastille active) | `bg-selected text-selected-foreground`      | Encre, texte blanc  |
| Accent (filets, onglet actif, focus)  | `border-accent`, `bg-accent`                | Orange              |
| Surface douce                         | `bg-surface`                                | Crème               |
| Séparateurs                           | bordure par défaut (`border-line`)          | Encre à 16 %        |
| Contour de champ de saisie            | `border-field`                              | `#7D858D`           |
| Erreur                                | `text-danger`                               | `#A3231A`           |
| Bouton de suppression (plein)         | `bg-danger text-danger-foreground`          | Rouge, texte blanc  |
| Bande sombre (pied de page)           | `bg-inverse text-inverse-foreground`        | Encre, texte blanc  |
| Survol du bouton principal            | `bg-primary-hover`                          | Mangue              |
| En-tête et pied de page               | classe `dark-island` + `bg-inverse`         | Nuit, texte crème   |
| Texte secondaire / titre sur bande    | `text-inverse-muted`, `text-inverse-accent` | `#C0C3C7`, mangue   |

### Contrastes mesurés (WCAG)

Seuils : **4,5:1** pour le texte courant, **3:1** pour les gros titres et les contours d'éléments.

| Combinaison                   | Contraste | Verdict                                               |
| ----------------------------- | --------- | ----------------------------------------------------- |
| Encre sur blanc               | 14,6:1    | Tout texte                                            |
| Encre sur crème               | 12,8:1    | Tout texte                                            |
| `#5D666E` sur blanc / crème   | 5,9 / 5,1 | Texte secondaire                                      |
| Orange dense sur blanc        | 5,1:1     | Tout texte (liens)                                    |
| Orange dense sur crème        | 4,5:1     | Tout texte, de justesse                               |
| Encre sur orange              | 4,6:1     | Tout texte (boutons)                                  |
| Encre sur mangue              | 7,9:1     | Tout texte                                            |
| Mangue sur encre              | 7,9:1     | Tout texte                                            |
| `#7D858D` sur blanc           | 3,7:1     | Contours uniquement, pas de texte                     |
| **Blanc sur orange**          | **3,2:1** | **Interdit** (sauf texte > 32 px)                     |
| **Mangue sur blanc**          | **1,8:1** | **Interdit**                                          |
| **Encre sur rouge `#A3231A`** | **2,0:1** | **Interdit** : texte blanc (`text-danger-foreground`) |

### Règles

- ✅ Les boutons portent du texte **encre** (`text-primary-foreground`), jamais blanc.
- ✅ Tout est en aplats : le dégradé orange → mangue (`bg-brand-gradient`) n'est plus employé
  par les boutons.
- ✅ `dark-island` (`globals.css`) donne les valeurs sombres à un bloc et à ses enfants, quel que
  soit le thème (en-tête, pied de page) : ne pas écrire `dark:` pour autant.
- ❌ La mangue ne s'emploie que sur fond sombre (`text-inverse-accent`).
- ❌ Pas d'`opacity-*` pour éclaircir un texte : utiliser `text-muted`.
- ✅ Les états (sélectionné, actif) ne reposent jamais sur la couleur seule : aplat plein,
  graisse, bordure ou icône en plus, pour les daltoniens.

### Mode sombre

Trois choix pour le visiteur, via le bouton de l'en-tête : **automatique** (suit le
téléphone ou l'ordinateur, par défaut), **clair**, **sombre**. Le choix est gardé dans le
navigateur (`localStorage`). Les jetons sont les mêmes ; seules leurs valeurs changent
(`[data-theme="dark"]` dans `globals.css`) : un composant n'a jamais à prévoir deux couleurs.
L'application Apps Script n'avait pas de mode sombre : ces valeurs sont propres à Locali.

| Rôle             | Clair              | Sombre             | Contraste (sombre) |
| ---------------- | ------------------ | ------------------ | ------------------ |
| Fond             | blanc              | `#141C24`          | —                  |
| Texte            | encre              | crème `#F3F0E8`    | 15:1               |
| Texte secondaire | `#5D666E`          | `#B3B6B8`          | 8,4:1              |
| Bouton principal | orange, encre      | orange, `#141C24`  | 5,4:1              |
| Lien             | orange dense       | mangue             | 9,3:1              |
| Sélection        | encre, texte blanc | crème, texte encre | 12,8:1             |
| Surface          | crème              | encre              | texte 12,8:1       |
| Erreur           | `#A3231A`          | `#F28B82`          | 7,2:1              |
| Texte sur rouge  | blanc (7,5:1)      | `#141C24`          | 7,6:1              |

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
| Étiquette (catégorie, intitulé de champ) | `LABEL` (`ui.ts`) : `text-xs`, capitales, demi-gras         |

Les `h1` sont en Barlow Condensed 800, en capitales (réglé dans `globals.css`) ; les autres
titres en Poppins 600, légèrement resserrés. Pas d'italique dans les titres : un `<em>` porte
`not-italic` et se distingue par la couleur.

### Règles

- Une seule taille de titre par niveau : ne pas inventer de `text-[22px]`.
- Texte courant jamais sous 14 px (`text-sm`) ; `text-xs` réservé aux étiquettes en capitales
  et aux mentions sous un prix.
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
