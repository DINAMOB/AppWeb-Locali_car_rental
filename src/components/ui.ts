/**
 * Class lists shared by several components, so the brand's few recurring shapes stay
 * identical everywhere (docs/charte-graphique.md). Colours come from the semantic tokens.
 */

/** Header link: bold, sentence case; an orange rule draws under it on hover. */
export const NAV_LINK =
  "relative py-2 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] text-sm font-semibold whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-accent after:transition-transform after:duration-300 after:ease-brand hover:after:scale-x-100";

/**
 * Main call to action: flat orange, ink text, lifts slightly on hover. Sentence case like
 * every other button, so a pair of actions (Accept / Refuse) reads as one family.
 */
export const BUTTON_PRIMARY =
  "bg-primary text-primary-foreground rounded-control shadow-card hover:shadow-raised inline-flex min-h-12 items-center justify-center gap-2 px-6 text-base leading-tight font-semibold transition motion-safe:hover:-translate-y-px disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted disabled:shadow-none motion-safe:disabled:translate-y-0";

/**
 * Secondary action: outlined, quieter than the primary one. Disabled = muted text, never
 * opacity (docs/charte-graphique.md).
 */
export const BUTTON_SECONDARY =
  "rounded-control border border-field bg-field-background inline-flex min-h-12 items-center justify-center gap-2 px-4 text-[0.9375rem] leading-tight font-semibold transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:text-muted disabled:hover:border-field";

/** Destructive or irreversible action (cancel, capture, delete): secondary shape, danger text. */
export const BUTTON_DANGER = `${BUTTON_SECONDARY} text-danger hover:border-danger`;

/** Filled danger button, for the final confirmation of a deletion. */
export const BUTTON_DANGER_SOLID =
  "rounded-control bg-danger text-danger-foreground inline-flex min-h-12 items-center justify-center gap-2 px-4 text-sm font-medium disabled:cursor-wait";

/** Small version, for the header. */
export const BUTTON_PRIMARY_SMALL =
  "bg-primary text-primary-foreground rounded-control shadow-card inline-flex min-h-10 items-center px-4 text-sm font-semibold";

/** Outlined pill on a dark or orange feature card ("Directions", "See the fleet"). */
export const BUTTON_PILL =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-current px-5 text-sm font-semibold transition-colors hover:bg-current/15";

/**
 * Title of a fold (<summary>): a round "+" on the right ("−" once open) and the link colour on
 * hover, so it reads as something to open. display:flex drops the browser's own triangle.
 */
export const DISCLOSURE =
  "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold transition-colors hover:text-link [&::-webkit-details-marker]:hidden after:grid after:size-8 after:shrink-0 after:place-items-center after:rounded-full after:border after:border-field after:text-lg after:leading-none after:font-normal after:content-['+'] hover:after:border-current [[open]>&]:after:content-['−']";

/** Small heading, category, column title: sentence case, never under 14 px (mockup 2026-12-24). */
export const LABEL = "text-sm font-medium";

/** Small capitals above a title: the home page and its search panel only (owner's choice). */
export const EYEBROW = "text-sm font-semibold tracking-[0.06em] uppercase";

/** Link with an underline that withdraws on hover ("← All cars", "See the whole fleet"). */
export const ACTION_LINK =
  "relative inline-flex items-baseline gap-2 before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-[position:0_100%] bg-no-repeat pb-0.5 text-sm font-medium transition-[background-size,color] duration-300 ease-brand hover:bg-[length:0_1px] hover:bg-[position:100%_100%] hover:text-link";

/** One tab of the customer account (account-tabs.tsx), and its sign-out button. */
export const ACCOUNT_TAB =
  "text-muted hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:border-accent -mb-px inline-flex min-h-12 items-center border-b-3 border-transparent px-3 text-[0.9375rem] font-medium whitespace-nowrap transition-colors aria-[current=page]:font-semibold";

/**
 * Phones: the action of a back office page, held at the bottom of the screen above the tab bar,
 * within reach of the thumb. From md up it stays where it is written.
 */
export const PHONE_ACTION =
  "max-md:bg-background max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-md:z-20 max-md:border-t max-md:px-5 max-md:py-3 max-md:[&_form]:w-full max-md:[&_a]:w-full max-md:[&_button]:w-full";

/** Phones: a page's own top bar in place of the site header (phone-bar.tsx, booking-flow.tsx). */
export const PHONE_BAR =
  "bg-inverse text-foreground dark-island sticky top-0 z-40 mx-[calc(50%-50vw)] -mt-8 flex min-h-14 items-center gap-1 px-5 pt-[env(safe-area-inset-top)] md:hidden print:hidden";
/** Its back arrow. */
export const PHONE_BACK =
  "rounded-control -ml-3 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center";

/**
 * Page title of the account, sign-in and booking pages, in the showroom's condensed capitals.
 * The back office keeps a smaller sentence-case title (globals.css, data-console).
 */
export const PAGE_TITLE = "text-[clamp(2rem,1.5rem+1.6vw,3rem)]";

/*
 * Three kinds of text on every page, never styled alike (docs/charte-graphique.md):
 * a title says what a block is, an information is a label and its value, a description
 * explains. A title never takes the small grey capitals of a label.
 */

/** Title of a block inside a page (h2): large, the text colour. */
export const SECTION_TITLE = "text-xl font-semibold";

/** Title under a section title (h3). */
export const SUBSECTION_TITLE = "text-base font-semibold";

/** Explanation under a title or beside a form: grey, normal weight, short lines. */
export const DESCRIPTION = "text-muted max-w-prose";

/** Label of an information (dt): small and grey, so the value stands out. */
export const INFO_TERM = "text-muted text-sm";

/** Value of an information (dd). */
export const INFO_VALUE = "font-medium";

/**
 * Row layouts for form fields, sized by what the field holds (ui-fields-data-review): a short
 * value in a short box, so the box says how much to type. One column on phones.
 * short: postal code, year, seats, percent, km. medium: date, time, phone, plate.
 * wide: email, name, city. Free text and street addresses take the full width.
 */
export const FIELD_ROW = {
  /** Two medium fields side by side (phone + birth date, issue + expiry date). */
  twoMedium: "grid gap-4 sm:grid-cols-[repeat(2,minmax(0,15rem))]",
  /** Postal code, city, country. */
  postalCityCountry: "grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,14rem)]",
  /** Up to four short numbers in a row (year, seats, km…). */
  short: "grid gap-4 grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,11rem))]",
} as const;

/** Width of a single field on its own row, by content (full width on phones). */
export const FIELD_WIDTH = {
  short: "sm:max-w-[9rem]",
  medium: "sm:max-w-[15rem]",
  wide: "sm:max-w-[28rem]",
} as const;

/**
 * Form field with its label inside the frame, a star when required, red when refused
 * (globals.css `.field`). Prefer the Field component (components/field.tsx); these are for
 * markup that cannot use it: <label className={FIELD}><span className={FIELD_LABEL}>…</span>
 * <input className={FIELD_CONTROL} /></label>.
 */
export const FIELD = "field";
export const FIELD_LABEL = "field-label";
/** Input, select or textarea inside a FIELD: no frame of its own. */
export const FIELD_CONTROL = "field-control";
/** Button-like control inside a FIELD (DateField, pickers): same look, value and icon in a row. */
export const FIELD_PICKER =
  "field-control flex cursor-pointer items-center justify-between gap-2 text-left tabular-nums";
