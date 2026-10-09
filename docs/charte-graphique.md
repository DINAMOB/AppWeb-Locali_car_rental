# Charte graphique Locali

Référence pour toute personne qui touche à l'interface (développeur, designer, assistant IA).
Les valeurs font foi dans [`src/app/globals.css`](../src/app/globals.css) ; ce document explique
**quoi utiliser et pourquoi**.

## 1. Couleurs

### Palette

| Nom        | Hex       |
| ---------- | --------- |
| Ardoise    | `#404D56` |
| Brun       | `#835C45` |
| Orange     | `#F4A75D` |
| Pêche      | `#FBDBBD` |
| Terracotta | `#B8704D` |

Deux teintes techniques complètent la palette, pour la lisibilité uniquement :
`#5B6670` (texte secondaire) et `#B91C1C` (erreurs).

### Rôles et jetons

Dans le code, on utilise **toujours le jeton sémantique**, jamais le hex ni `brand-*` :
changer une teinte se fait alors à un seul endroit.

| Rôle                                | Jeton Tailwind                       | Couleur              |
| ----------------------------------- | ------------------------------------ | -------------------- |
| Texte principal                     | `text-foreground` (par défaut)       | Ardoise              |
| Texte secondaire                    | `text-muted`                         | `#5B6670`            |
| Bouton principal                    | `bg-primary text-primary-foreground` | Ardoise, texte blanc |
| Lien                                | `text-link`                          | Brun                 |
| Élément sélectionné                 | `bg-selected text-white`             | Brun, texte blanc    |
| Accent (bandeaux, indicateur actif) | `border-accent`, `bg-accent`         | Orange               |
| Surface douce (panneaux, survol)    | `bg-surface`                         | Pêche                |
| Séparateurs                         | bordure par défaut (`border-line`)   | Pêche                |
| Contour de champ de saisie          | `border-field`                       | Terracotta           |
| Erreur                              | `text-danger`                        | `#B91C1C`            |

### Contrastes mesurés (WCAG)

Seuils : **4,5:1** pour le texte courant, **3:1** pour les gros titres et les contours d'éléments.

| Combinaison          | Contraste | Verdict                           |
| -------------------- | --------- | --------------------------------- |
| Ardoise sur blanc    | 8,7:1     | Tout texte                        |
| Blanc sur ardoise    | 8,7:1     | Tout texte                        |
| Ardoise sur pêche    | 6,6:1     | Tout texte                        |
| Brun sur blanc       | 5,9:1     | Tout texte (liens)                |
| `#5B6670` sur blanc  | 5,9:1     | Texte secondaire                  |
| `#5B6670` sur pêche  | 4,46:1    | Juste sous le seuil : éviter      |
| Terracotta sur blanc | 3,8:1     | Contours uniquement, pas de texte |
| Ardoise sur orange   | 4,4:1     | Gros titres uniquement            |
| **Blanc sur orange** | **2,0:1** | **Interdit**                      |

### Règles

- ✅ L'orange est la **signature** : bandeau de 4 px en haut de l'en-tête, du pied de page et
  du panneau de réservation, onglet actif, halo de focus.
- ❌ **Jamais de texte sur fond orange.** Les boutons sont en ardoise.
- ❌ Pas d'`opacity-*` pour éclaircir un texte : utiliser `text-muted`.
- ✅ Sur fond pêche, le texte reste en ardoise (`text-foreground`), même le texte secondaire.
- ✅ Les états (sélectionné, actif) ne reposent jamais sur la couleur seule : graisse, bordure
  ou icône en plus, pour les daltoniens.

### Mode sombre

Trois choix pour le visiteur, via le bouton de l'en-tête : **automatique** (suit le
téléphone ou l'ordinateur, par défaut), **clair**, **sombre**. Le choix est gardé dans le
navigateur (`localStorage`). Les jetons sont les mêmes ; seules leurs valeurs changent
(`[data-theme="dark"]` dans `globals.css`) : un composant n'a jamais à prévoir deux couleurs.

| Rôle               | Clair                | Sombre                  | Contraste (sombre) |
| ------------------ | -------------------- | ----------------------- | ------------------ |
| Fond               | blanc                | `#232B31`               | —                  |
| Texte              | ardoise              | `#FAF3EC` (crème)       | 13:1               |
| Texte secondaire   | `#5B6670`            | `#B9B2AA`               | 6,9:1              |
| Bouton principal   | ardoise, texte blanc | orange, texte `#232B31` | 7,2:1              |
| Lien, sélection    | brun                 | orange                  | 7,2:1              |
| Surface (panneaux) | pêche                | ardoise                 | texte 7,9:1        |
| Erreur             | `#B91C1C`            | `#F87171`               | 5,2:1              |

En sombre, l'orange peut porter du texte **foncé** (7,2:1) : c'est la seule situation où il
sert de fond de bouton. Le blanc sur orange reste interdit dans les deux thèmes.

## 2. Typographie

### Polices

| Usage                        | Police         | Chargement                        |
| ---------------------------- | -------------- | --------------------------------- |
| Texte et titres              | **Geist**      | `next/font/google`, auto-hébergée |
| Références, chiffres alignés | **Geist Mono** | `next/font/google`, auto-hébergée |

`next/font` télécharge les polices au build et les sert depuis le site : aucune requête vers
Google côté visiteur (pas de cookie, rien à déclarer dans la politique de confidentialité).

### Échelle

| Élément                                  | Classes                                           |
| ---------------------------------------- | ------------------------------------------------- |
| Titre d'accueil (une seule fois)         | `text-4xl font-bold`                              |
| Titre d'une fiche véhicule               | `text-3xl font-semibold`                          |
| Titre de page                            | `text-2xl font-semibold`                          |
| Titre de bloc, mise en avant             | `text-lg font-semibold`                           |
| Texte courant                            | taille par défaut (16 px)                         |
| Texte d'appoint, tableaux                | `text-sm`                                         |
| Étiquette (catégorie, intitulé de champ) | `text-xs font-semibold uppercase tracking-widest` |
| Référence `LOC-XXXXXX`, immatriculation  | `font-mono`                                       |
| Prix et heures dans une liste            | `tabular-nums` (chiffres de même largeur)         |

### Règles

- Une seule taille de titre par niveau : ne pas inventer de `text-[22px]`.
- Texte courant jamais sous 14 px (`text-sm`) ; `text-xs` réservé aux étiquettes en majuscules.
- Montants, dates et heures passent par le formateur next-intl (`formatCents`, `format.dateTime`),
  jamais construits à la main.

## 3. Logo

| Fichier                                                     | Usage                  | État                      |
| ----------------------------------------------------------- | ---------------------- | ------------------------- |
| [`public/brand/logo.png`](../public/brand/logo.png) (94×80) | Fonds clairs (en-tête) | ✅ En place               |
| Version pour fond sombre                                    | Pied de page ardoise   | ⏳ À fournir (PNG ou SVG) |

- Toujours avec un texte alternatif traduit (`Nav.logoAlt`).
- Une version **SVG** serait préférable : nette à toutes les tailles, plus légère.

## 4. Questions ouvertes

- **Police de marque ?** L'ancien site utilisait une police à empattements (serif) pour les
  titres et une chasse fixe pour les étiquettes. Si une police de titres fait partie de la
  charte, l'ajouter via `next/font` et compléter la section 2.
- **Logo pour fond sombre ?** En attendant, le logo est posé sur une pastille blanche en mode
  sombre.
