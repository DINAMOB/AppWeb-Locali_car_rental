import { z } from "zod";

/**
 * Look and wording of the PDF documents (D61): header, footer, free texts and extra contract
 * clauses, edited from /admin/documents (LEGAL right). Each publication is a new
 * DocumentTemplate row, never edited: a document renders with the version in force at its own
 * date (contract createdAt, invoice issuedAt), so a PDF already issued never changes. The
 * contract's free texts and clauses are also copied into the contract itself (schema 9), so the
 * signature covers them. Pure: the database side is src/server/document-templates.ts.
 */

/**
 * Accent colours of the PDF, from the charter (docs/charte-graphique.md): `rule` draws the line
 * under the header, `text` colours the titles. Orange text on white is 3.2:1, too pale for
 * reading: titles in orange use the dense orange.
 */
export const PDF_ACCENTS = {
  orange: { rule: "#F2641E", text: "#B84C17" },
  orangeDense: { rule: "#B84C17", text: "#B84C17" },
  ink: { rule: "#1E2A36", text: "#1E2A36" },
} as const;
export type PdfAccent = keyof typeof PDF_ACCENTS;
export const PDF_ACCENT_NAMES = Object.keys(PDF_ACCENTS) as PdfAccent[];

/** light: public/brand/logo.png on white; dark: logo-dark.png on an ink band; none: no logo. */
export const PDF_LOGOS = ["light", "dark", "none"] as const;
export type PdfLogo = (typeof PDF_LOGOS)[number];

/** Free texts per language: the contract and the invoice are written in one language each. */
const localized = (max: number) => z.object({ fr: z.string().max(max), en: z.string().max(max) });

export const CLAUSE_TITLE_MAX = 120;
export const CLAUSE_TEXT_MAX = 4000;
export const MAX_CLAUSES = 20;
export const TEXT_MAX = 1000;
export const CONTACT_MAX = 500;
export const NOTE_MAX = 300;

const clauseSchema = z.object({
  title: z.string().trim().min(1).max(CLAUSE_TITLE_MAX),
  text: z.string().trim().min(1).max(CLAUSE_TEXT_MAX),
});
export type DocumentClause = z.infer<typeof clauseSchema>;

export const documentTemplateSchema = z.object({
  logo: z.enum(PDF_LOGOS),
  accent: z.enum(["orange", "orangeDense", "ink"]),
  /** Agency contact block of the header (several lines, same in both languages); "" = hidden. */
  contact: z.string().max(CONTACT_MAX),
  /** Legal mentions at the bottom of every page. */
  footer: localized(TEXT_MAX),
  invoiceIntro: localized(TEXT_MAX),
  invoiceClosing: localized(TEXT_MAX),
  contractIntro: localized(TEXT_MAX),
  contractClosing: localized(TEXT_MAX),
  /** Extra contract clauses, on top of the CGL; the same clauses in both languages. */
  clauses: z
    .object({
      fr: z.array(clauseSchema).max(MAX_CLAUSES),
      en: z.array(clauseSchema).max(MAX_CLAUSES),
    })
    .refine((c) => c.fr.length === c.en.length, "clausesMismatch"),
});
export type DocumentTemplateContent = z.infer<typeof documentTemplateSchema>;

const EMPTY = { fr: "", en: "" };

/** Before any publication: the logo, the orange accent, no free text, no extra clause. */
export const DEFAULT_DOCUMENT_TEMPLATE: DocumentTemplateContent = {
  logo: "light",
  accent: "orange",
  contact: "",
  footer: EMPTY,
  invoiceIntro: EMPTY,
  invoiceClosing: EMPTY,
  contractIntro: EMPTY,
  contractClosing: EMPTY,
  clauses: { fr: [], en: [] },
};

/** Reads DocumentTemplate.content back; null when unreadable (written by a newer app?). */
export function parseDocumentTemplate(json: unknown): DocumentTemplateContent | null {
  const parsed = documentTemplateSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export type TemplateInForce = { version: number | null; content: DocumentTemplateContent };

/**
 * The newest version published at or before `at`; the default when there is none. An unreadable
 * row falls back to the newest readable one before it, then the default: a document must always
 * render.
 */
export function templateInForce(
  versions: { version: number; publishedAt: Date; content: unknown }[],
  at: Date,
): TemplateInForce {
  const candidates = versions
    .filter((v) => v.publishedAt.getTime() <= at.getTime())
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || b.version - a.version);
  for (const v of candidates) {
    const content = parseDocumentTemplate(v.content);
    if (content) return { version: v.version, content };
  }
  return { version: null, content: DEFAULT_DOCUMENT_TEMPLATE };
}

/**
 * Editing format of the clauses, the same as the terms editor (toTermsMarkup): "## " starts a
 * clause (its title), the text follows; blank lines separate paragraphs.
 */
export function toClausesMarkup(clauses: DocumentClause[]): string {
  return clauses.map((c) => `## ${c.title}\n\n${c.text}`).join("\n\n");
}

/**
 * Reads the clauses back. Empty text = no clause. null when text comes before the first title,
 * or a clause has a title without text.
 */
export function parseClausesMarkup(markup: string): DocumentClause[] | null {
  const clauses: { title: string; paragraphs: string[] }[] = [];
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
      clauses.push({ title, paragraphs: [] });
      const text = rest.join(" ").trim();
      if (text) clauses[clauses.length - 1].paragraphs.push(text);
    } else {
      const current = clauses.at(-1);
      if (!current) return null;
      current.paragraphs.push(block.split("\n").join(" "));
    }
  }
  if (clauses.some((c) => c.paragraphs.length === 0)) return null;
  return clauses.map((c) => ({ title: c.title, text: c.paragraphs.join("\n\n") }));
}

/** Names of the editor's fields (the admin form and the preview route read the same ones). */
export const TEMPLATE_FIELDS = {
  logo: "logo",
  accent: "accent",
  contact: "contact",
  note: "note",
  localized: ["footer", "invoiceIntro", "invoiceClosing", "contractIntro", "contractClosing"],
  clauses: "clauses",
} as const;

export type TemplateFormError = "invalid" | "clausesMismatch" | "tooLong";

/**
 * Reads the editor's form: `logo`, `accent`, `contact`, `<field>.fr` / `<field>.en` for each
 * free text, `clauses.fr` / `clauses.en` in the clause markup, and the optional `note`.
 */
export function parseTemplateForm(
  formData: FormData,
):
  | { ok: true; content: DocumentTemplateContent; note: string | null }
  | { ok: false; error: TemplateFormError } {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
  };
  const fr = parseClausesMarkup(text("clauses.fr"));
  const en = parseClausesMarkup(text("clauses.en"));
  if (!fr || !en) return { ok: false, error: "invalid" };
  const note = text(TEMPLATE_FIELDS.note);
  if (note.length > NOTE_MAX) return { ok: false, error: "tooLong" };
  const localizedValue = (field: string) => ({
    fr: text(`${field}.fr`),
    en: text(`${field}.en`),
  });
  const parsed = documentTemplateSchema.safeParse({
    logo: text(TEMPLATE_FIELDS.logo),
    accent: text(TEMPLATE_FIELDS.accent),
    contact: text(TEMPLATE_FIELDS.contact),
    footer: localizedValue("footer"),
    invoiceIntro: localizedValue("invoiceIntro"),
    invoiceClosing: localizedValue("invoiceClosing"),
    contractIntro: localizedValue("contractIntro"),
    contractClosing: localizedValue("contractClosing"),
    clauses: { fr, en },
  });
  if (parsed.success) return { ok: true, content: parsed.data, note: note || null };
  const issues = parsed.error.issues;
  if (issues.some((i) => i.message === "clausesMismatch")) {
    return { ok: false, error: "clausesMismatch" };
  }
  if (issues.some((i) => i.code === "too_big")) return { ok: false, error: "tooLong" };
  return { ok: false, error: "invalid" };
}
