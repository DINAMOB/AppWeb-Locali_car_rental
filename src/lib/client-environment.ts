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

/** The little pictures of each theme, drawn as a strip under the header (decoration only). */
export const THEME_DECOR: Record<Exclude<SiteThemeName, "NONE">, string> = {
  CHRISTMAS: "❄️ 🎄 ⭐ 🎁",
  NEW_YEAR: "✨ 🎆 🥂 🎉",
  EASTER: "🐣 🌷 🥚 🐰",
  SUMMER: "☀️ 🌴 🌊 🕶️",
  HALLOWEEN: "🎃 🦇 👻 🕸️",
};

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
