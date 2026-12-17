import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_TEMPLATE,
  documentTemplateSchema,
  parseClausesMarkup,
  parseTemplateForm,
  templateInForce,
  toClausesMarkup,
  type DocumentTemplateContent,
} from "./document-template";

const v = (version: number, iso: string, content: unknown) => ({
  version,
  publishedAt: new Date(iso),
  content,
});
const withContact = (contact: string): DocumentTemplateContent => ({
  ...DEFAULT_DOCUMENT_TEMPLATE,
  contact,
});

describe("templateInForce", () => {
  const versions = [
    v(1, "2026-12-01T00:00:00Z", withContact("v1")),
    v(2, "2026-12-10T00:00:00Z", withContact("v2")),
  ];
  it("gives the default before the first version", () => {
    expect(templateInForce(versions, new Date("2026-11-30T00:00:00Z"))).toEqual({
      version: null,
      content: DEFAULT_DOCUMENT_TEMPLATE,
    });
  });
  it("picks the version in force at the document's date", () => {
    expect(templateInForce(versions, new Date("2026-12-05T00:00:00Z")).version).toBe(1);
    expect(templateInForce(versions, new Date("2026-12-10T00:00:00Z")).content.contact).toBe("v2");
    expect(templateInForce(versions, new Date("2027-01-01T00:00:00Z")).version).toBe(2);
  });
  it("falls back past an unreadable row", () => {
    const broken = [...versions, v(3, "2026-12-15T00:00:00Z", { logo: "gold" })];
    expect(templateInForce(broken, new Date("2026-12-20T00:00:00Z")).version).toBe(2);
    expect(templateInForce([broken[2]], new Date("2026-12-20T00:00:00Z")).version).toBeNull();
  });
});

describe("documentTemplateSchema", () => {
  it("refuses a footer that is too long", () => {
    const long = { ...DEFAULT_DOCUMENT_TEMPLATE, footer: { fr: "x".repeat(1001), en: "" } };
    expect(documentTemplateSchema.safeParse(long).success).toBe(false);
  });
  it("refuses clauses that differ in number between languages", () => {
    const content = {
      ...DEFAULT_DOCUMENT_TEMPLATE,
      clauses: { fr: [{ title: "A", text: "B" }], en: [] },
    };
    const parsed = documentTemplateSchema.safeParse(content);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0].message).toBe("clausesMismatch");
  });
});

describe("clauses markup", () => {
  it("round-trips titles and paragraphs", () => {
    const clauses = [
      { title: "Animaux", text: "Interdits à bord.\n\nSauf chien guide." },
      { title: "Tabac", text: "Véhicule non-fumeur." },
    ];
    expect(parseClausesMarkup(toClausesMarkup(clauses))).toEqual(clauses);
  });
  it("reads an empty text as no clause, and refuses text before a title", () => {
    expect(parseClausesMarkup("  ")).toEqual([]);
    expect(parseClausesMarkup("Texte\n\n## Titre\n\nSuite")).toBeNull();
    expect(parseClausesMarkup("## Titre seul")).toBeNull();
  });
});

describe("parseTemplateForm", () => {
  const form = (fields: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, value] of Object.entries({ logo: "dark", accent: "ink", ...fields })) {
      fd.set(k, value);
    }
    return fd;
  };
  it("reads every field", () => {
    const result = parseTemplateForm(
      form({
        contact: "Locali\r\n0692 20 01 44",
        "footer.fr": "SAS LOCALI",
        "footer.en": "LOCALI SAS",
        "invoiceIntro.fr": "Merci",
        "clauses.fr": "## Animaux\n\nInterdits.",
        "clauses.en": "## Pets\n\nNot allowed.",
        note: "Nouvelle adresse",
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      note: "Nouvelle adresse",
      content: {
        logo: "dark",
        accent: "ink",
        contact: "Locali\n0692 20 01 44",
        footer: { fr: "SAS LOCALI", en: "LOCALI SAS" },
        invoiceIntro: { fr: "Merci", en: "" },
        clauses: { fr: [{ title: "Animaux" }], en: [{ title: "Pets" }] },
      },
    });
  });
  it("refuses clauses that do not match, a bad markup, an unknown logo, a long note", () => {
    expect(parseTemplateForm(form({ "clauses.fr": "## A\n\nB" }))).toEqual({
      ok: false,
      error: "clausesMismatch",
    });
    expect(parseTemplateForm(form({ "clauses.fr": "sans titre" }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(parseTemplateForm(form({ logo: "gold" }))).toEqual({ ok: false, error: "invalid" });
    expect(parseTemplateForm(form({ note: "x".repeat(301) }))).toEqual({
      ok: false,
      error: "tooLong",
    });
    expect(parseTemplateForm(form({ "footer.en": "x".repeat(1001) }))).toEqual({
      ok: false,
      error: "tooLong",
    });
  });
});
