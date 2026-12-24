// Customer environment (D66): the message on top of the customer pages, the seasonal theme and
// the "view as a customer" switch. Pure: shared by the server, the admin page and the site.

export const SITE_THEMES = [
  "NONE",
  "CHRISTMAS",
  "NEW_YEAR",
  "EASTER",
  "SUMMER",
  "HALLOWEEN",
] as const;
export type SiteThemeName = (typeof SITE_THEMES)[number];

export const SITE_MESSAGE_TONES = ["INFO", "SUCCESS", "WARNING"] as const;
export type SiteMessageToneName = (typeof SITE_MESSAGE_TONES)[number];

/** Longest message: one or two lines on a phone. */
export const SITE_MESSAGE_MAX = 200;

/** Cookie of the preview: a team member sees the customer pages instead of being sent back. */
export const VIEW_AS_COOKIE = "locali_view_as";
/** How long a preview lasts without being stopped. */
export const VIEW_AS_SECONDS = 2 * 60 * 60;

export type SeasonName = Exclude<SiteThemeName, "NONE">;

/** Drawings of a theme (public/brand/season): the thing to touch, the profile's hat, the garland. */
export const seasonArt = (theme: SeasonName, part: "toy" | "hat") =>
  `/brand/season/${theme.toLowerCase()}-${part}.svg`;

/** Set in the visitor's browser once they stopped the animation. */
export const SEASON_STILL_KEY = "locali_season_still";

/**
 * How much of the season a page shows: garland and hat only in the back office and where people
 * type, sign or pay; everything elsewhere; nothing on the maintenance page. `path` starts with
 * the language.
 */
export function seasonPlace(path: string): "none" | "quiet" | "full" {
  if (/^\/[a-z]{2}\/maintenance(\/|$)/.test(path)) return "none";
  return /^\/[a-z]{2}(\/(cars(\/.*)?|help|account|account\/bookings)?)?$/.test(path)
    ? "full"
    : "quiet";
}

export type SiteMessage = { text: string; tone: SiteMessageToneName };

/**
 * The message shown now in this language: the French one when the other is empty, none once its
 * end has passed or when both are empty.
 */
export function activeSiteMessage(
  row: {
    siteMessageFr: string | null;
    siteMessageEn: string | null;
    siteMessageTone: SiteMessageToneName;
    siteMessageUntil: Date | null;
  },
  locale: string,
  now: Date,
): SiteMessage | null {
  if (row.siteMessageUntil && row.siteMessageUntil <= now) return null;
  const text = (
    (locale === "en" ? row.siteMessageEn?.trim() : "") ||
    row.siteMessageFr ||
    ""
  ).trim();
  return text ? { text, tone: row.siteMessageTone } : null;
}
