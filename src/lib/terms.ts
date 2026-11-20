import type { Messages } from "next-intl";

/**
 * Rental terms (CGL, /terms). The version the customer accepts is stored on each booking
 * (Booking.termsVersion / termsAcceptedAt), see docs/legal.md section 2.
 *
 * Since staff can edit them (/admin/legal), the terms in force are the newest TermsVersion row
 * (src/server/legal-documents.ts). Until the first publication, the text below applies: the
 * sections of messages/<locale>.json (Terms.sections) with this version.
 * `draft` shows the "provisional text" banner.
 */
export const TERMS = { version: "0.3", date: "2026-11-20", draft: true } as const;

/** Name of the checkbox; its value is the version displayed when the customer ticked it. */
export const TERMS_FIELD = "acceptTerms";

/** One article: a title and its paragraphs. Paragraphs may hold the tags of TERMS_TAGS. */
export type TermsSection = { key: string; title: string; paragraphs: string[] };

/** The terms in force, in every language of the site. `date` is YYYY-MM-DD. */
export type TermsText = {
  version: string;
  date: string;
  draft: boolean;
  sections: { fr: TermsSection[]; en: TermsSection[] };
};

/** Markup allowed in a paragraph: bold and links to the other legal pages. */
export const TERMS_TAGS = ["strong", "legal", "terms", "privacy"] as const;

const TAG_PATTERN = new RegExp(`<(${TERMS_TAGS.join("|")})>([\\s\\S]*?)</\\1>`, "g");

/** Splits a paragraph into text and tagged chunks, for rendering. Unknown tags stay as text. */
export function splitTags(
  text: string,
): ({ text: string } | { tag: (typeof TERMS_TAGS)[number]; text: string })[] {
  const parts: ({ text: string } | { tag: (typeof TERMS_TAGS)[number]; text: string })[] = [];
  let last = 0;
  for (const match of text.matchAll(TAG_PATTERN)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ tag: match[1] as (typeof TERMS_TAGS)[number], text: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** "<privacy>privacy policy</privacy>" -> "privacy policy" (contracts keep plain text). */
export const stripTags = (text: string) => text.replace(TAG_PATTERN, "$2");

/** The built-in sections of messages/<locale>.json, raw (tags kept). */
export function termsFromMessages(messages: Messages): TermsSection[] {
  return Object.entries(messages.Terms.sections).map(([key, section]) => ({
    key,
    title: section.title,
    paragraphs: Object.entries(section)
      .filter(([p]) => /^p\d+$/.test(p))
      .map(([, text]) => text),
  }));
}

/**
 * Editing format of the admin page: "## " starts an article (its title), blank lines separate
 * paragraphs. Simple enough for a plain textarea.
 */
export function toTermsMarkup(sections: TermsSection[]): string {
  return sections.map((s) => [`## ${s.title}`, ...s.paragraphs].join("\n\n")).join("\n\n");
}

/**
 * Reads the editing format back. null when there is no article, or when text comes before the
 * first title or an article has no paragraph. Keys are numbered (article-1…): they only name the
 * sections inside a frozen contract.
 */
export function parseTermsMarkup(markup: string): TermsSection[] | null {
  const sections: TermsSection[] = [];
  const blocks = markup
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  for (const block of blocks) {
    const [first, ...rest] = block.split("\n");
    if (first.startsWith("## ")) {
      const title = first.slice(3).trim();
      if (!title) return null;
      sections.push({ key: `article-${sections.length + 1}`, title, paragraphs: [] });
      const text = rest.join(" ").trim();
      if (text) sections[sections.length - 1].paragraphs.push(text);
    } else {
      const current = sections.at(-1);
      if (!current) return null;
      current.paragraphs.push(block.split("\n").join(" "));
    }
  }
  if (sections.length === 0 || sections.some((s) => s.paragraphs.length === 0)) return null;
  return sections;
}

/** Versions are "major.minor" numbers: 0.2, 1.0, 1.12. */
export const TERMS_VERSION_PATTERN = /^\d{1,3}\.\d{1,3}$/;

/** Whether `next` comes after `current` (1.10 after 1.9). */
export function isLaterVersion(next: string, current: string): boolean {
  const [a, b] = next.split(".").map(Number);
  const [c, d] = current.split(".").map(Number);
  return a > c || (a === c && b > d);
}

/** Suggested number for the next publication: one minor step up. */
export function nextTermsVersion(current: string): string {
  const [major, minor] = current.split(".").map(Number);
  return `${major}.${minor + 1}`;
}

/**
 * Reads the acceptance from a booking form. Rejected when unticked, or when the page showed
 * another version than `currentVersion` (terms republished while the page was open).
 */
export function readTermsAcceptance(
  formData: FormData,
  now: Date,
  currentVersion: string,
): { termsVersion: string; termsAcceptedAt: Date } | null {
  const accepted = formData.get(TERMS_FIELD);
  if (accepted !== currentVersion) return null;
  return { termsVersion: currentVersion, termsAcceptedAt: now };
}
