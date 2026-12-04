---
name: Locali — Plein phare
description: Car rental from a rooted Réunion agency, staged like a premium rental showroom.
colors:
  ink: "#1E2A36"
  night: "#0E141A"
  cream: "#F3F0E8"
  orange: "#F2641E"
  orange-light: "#F5834B"
  orange-ink: "#B84C17"
  mango: "#FBB117"
  white: "#FFFFFF"
  muted: "#5D666E"
  danger: "#A3231A"
typography:
  display:
    fontFamily: "Barlow Condensed, Poppins, system-ui, sans-serif"
    fontSize: "clamp(2.75rem, 1.1rem + 5.4vw, 6.5rem)"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "0"
  body:
    fontFamily: "Poppins, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.62
  label:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    letterSpacing: "0.06em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
rounded:
  control: "12px"
  card: "16px"
  panel: "24px"
components:
  button-primary:
    backgroundColor: "{colors.orange-light}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "48px"
  search-panel:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.card}"
  header:
    backgroundColor: "{colors.night}"
    textColor: "{colors.cream}"
---

<!--
DIRECTION CONTRACT (owner brief, November 2026: "dans ce style", pointing at a large premium
car-rental site; replaces "Topo-guide". The reference is a style, not a brand: Locali keeps its
own logo, palette, copy and agency. An Uber-like "Borne" direction was tried after it, then the
owner asked to go back to this one.)
THESIS: Locali looks like the big premium renters (confidence, speed, a car is one click away),
while saying what they cannot: one agency, here on Réunion.
OWN-WORLD: a showroom: night header and footer, a full-bleed photo carrying a white rounded search
panel, heavy condensed capitals on an orange band, rounded cream cards with the car on their
floor, solid orange buttons, outlined pills and slanted outlined badges.
STORY: visitors search first (the panel is the first thing under the header), read the promise on
the orange band, see the terms and the free cars, then how it works and where the agency is.
FIRST VIEWPORT (1366×768): header, the search panel on the photo, the orange band with the title.
Phones: the search panel and its button fill the first screen.
RULES KEPT FROM THE CHARTE: ink text on orange (never white), mango only on dark grounds.
-->

# Design System: Locali — Plein phare

## Overview

Locali is a local rental agency in Réunion. The interface takes the codes of a premium rental showroom: black bands top and bottom, a large photo with the search panel laid on it, a manifesto title in heavy condensed capitals on an orange band, rounded cards, bold solid buttons. The local agency is the one thing the big renters cannot show: it gets its own orange feature card (address, map, route links) and names the search panel's place.

## Colors

Palette fixed by the owner (`docs/charte-graphique.md`, contrasts binding).

- **Night `#0E141A`** — header and footer in both themes (`dark-island` + `bg-inverse`).
- **Ink `#1E2A36`** — text.
- **Orange light `#F5834B`** (`bg-primary`) — buttons, the manifesto band, the agency card, the round arrow on vehicle cards. Ink text only on it (5.7:1).
- **Orange `#F2641E`** (`accent`) — thin rules, active tab, focus: the lighter orange would fall under 3:1 on white.
- **Mango `#FBB117`** — button hover (ink text 7.9:1); accents on dark grounds (step numbers).
- **Cream `#F3F0E8`** — vehicle cards (the showroom floor), the place field of the search panel.
- **Orange dense `#B84C17`** — links, icons of the facts row on light grounds.

## Typography

- **Display: Barlow Condensed** 800, capitals: page titles (`h1`, global), section titles, vehicle names, prices, badges (`.font-display`). No italic: emphasis, if any, is colour.
- **Body: Poppins**; buttons and nav in semibold sentence case; labels in `LABEL` (small semibold capitals).
- **Mono: Geist Mono** for booking references and plates.

## Layout

- Page column: `wrap` (88rem, fluid gutter).
- Home: photo hero full width under the header, the search panel at its top (one row from `lg`: place, departure, return, button); the orange band; a facts row; the fleet carousel; two feature cards side by side (how it works, the agency).

## Elevation & Depth

- `shadow-raised` on the search panel (it floats on the photo), on a hovered vehicle card and on floating UI. Nothing else casts a shadow.
- The photo is darkened at the top so the header and panel sit on it.
- Scroll reveal (`reveal` utility, owner request): below the first screen, home blocks rise and fade in as they enter, driven by the scroll (CSS view timeline, plays backwards when scrolling up). The facts row staggers left to right, the agency card follows the steps card (`--reveal-step`). Off for reduced motion and where view timelines are unsupported; never on carousel items.

## Shapes

- Radii: 12 (controls, fields), 16 (cards, panel, photos), 24 (feature cards). Pills (`rounded-full`) for chips, outlined buttons and round arrows.
- **Slanted badge** (`badge-slant`): a parallelogram outline in the current colour around upright text (agency hours, step numbers).

## Components

- **Header**: night band, transparent logo, bold sentence-case links.
- **Search panel** (`RentalSearchForm variant="express"`): white, rounded, raised; the agency as a fact (pin icon), two outlined date boxes with calendar icon and time, the orange button. Once scrolled past, the dates stay editable in a cream bar with an orange rule fixed under the header (`StickySearchBar`).
- **Manifesto band**: orange, centred label, `h1` in heavy capitals in two tones (owner: the line reads in two beats): ink, then the `<em>` part in mango on a slanted ink band (`-skew-x-8`; white or mango straight on orange fail contrast), subtitle. Photo and band fill the first screen together: the band ends on the bottom edge, the photo takes the height left, with the search panel centred in it (where the eye lands first). From md up a "Découvrir" pill (`ScrollCue`, a mouse whose mango wheel rolls) sits at the screen's foot until the visitor scrolls, and scrolls to the facts row.
- **Facts row**: icon + big value + muted label, four columns (two on phones).
- **Vehicle card**: cream rounded card; category, name in capitals, the car on the card floor, spec chips, big price, orange round arrow; shadow and a slight zoom of the car on hover.
- **Feature cards**: white ringed in orange (how it works, slanted step numbers in dense orange, orange button; owner: "orange and white, no grey") and orange (`AgencyLocation variant="feature"`: address, map once the coordinates are known, route pills). In production the orange card waits for the address and the dark one takes the row.
- **Footer**: night band, a big heavy tagline, link columns, agency details.
- **Back office** (`data-console`, owner's reference: an app dashboard): a warm tinted ground (`bg-canvas`) under white panels. The side menu is docked to the left edge, white, full height under the header, the current area a filled ink pill (`bg-selected`); its chevron folds it to a rail of icons (labels as tooltips), remembered by the `locali-console-nav` cookie. Its groups fold under their headings (chevron), closed by default except the one holding the current page. Phones keep the bottom bar and the Menu panel. Page titles are bold sentence case (Poppins 700), not the showroom capitals. Tabs are a segmented control (`TabLinks look="pills"`). Dashboard figures are white cards washed with their tone from the corner (orange = good, ink = cars out, red = to act on, neutral), a round icon badge, the big number, a gauge for rates and "Détail ›" when the card opens a page. Agenda and fleet lists sit in white cards with a soft shadow.

## Do's and Don'ts

- Do keep the search panel first: it is what the visitor came for.
- Do use the slanted badge for one figure per card, never for running text.
- Don't put white text on orange or mango text on white.
- Don't copy another renter's logo, colours, wording or photos: the reference is a style.
- Don't bring back the gradient on buttons; flat colour only.
