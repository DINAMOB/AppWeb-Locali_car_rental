import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import {
  isLaterVersion,
  nextTermsVersion,
  parseTermsMarkup,
  readTermsAcceptance,
  splitTags,
  stripTags,
  termsFromMessages,
  TERMS_FIELD,
  toTermsMarkup,
} from "./terms";

const NOW = new Date("2026-10-09T06:00:00Z");
const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("readTermsAcceptance", () => {
  it("records the current version and the time of acceptance", () => {
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: "1.3" }), NOW, "1.3")).toEqual({
      termsVersion: "1.3",
      termsAcceptedAt: NOW,
    });
  });

  it("rejects an unticked box", () => {
    expect(readTermsAcceptance(form({}), NOW, "1.3")).toBeNull();
  });

  it("rejects a version other than the current one", () => {
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: "1.2" }), NOW, "1.3")).toBeNull();
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: "on" }), NOW, "1.3")).toBeNull();
  });
});

describe("terms markup", () => {
  it("round-trips the built-in terms of both languages", () => {
    for (const messages of [fr, en]) {
      const sections = termsFromMessages(messages);
      const parsed = parseTermsMarkup(toTermsMarkup(sections));
      expect(parsed?.map((s) => [s.title, s.paragraphs])).toEqual(
        sections.map((s) => [s.title, s.paragraphs]),
      );
    }
  });

  it("joins wrapped lines and numbers the articles", () => {
    expect(parseTermsMarkup("## One\nfirst\nline\n\nsecond\n\n\n## Two\r\n\r\nthird")).toEqual([
      { key: "article-1", title: "One", paragraphs: ["first line", "second"] },
      { key: "article-2", title: "Two", paragraphs: ["third"] },
    ]);
  });

  it("refuses text before the first title, empty articles and empty text", () => {
    expect(parseTermsMarkup("intro\n\n## One\n\ntext")).toBeNull();
    expect(parseTermsMarkup("## One\n\n## Two\n\ntext")).toBeNull();
    expect(parseTermsMarkup("  \n\n ")).toBeNull();
  });
});

describe("tags", () => {
  it("splits known tags and leaves the rest as text", () => {
    expect(splitTags("See <privacy>the policy</privacy> and <b>x</b>.")).toEqual([
      { text: "See " },
      { tag: "privacy", text: "the policy" },
      { text: " and <b>x</b>." },
    ]);
    expect(stripTags("a <legal>notice</legal> b")).toBe("a notice b");
  });
});

describe("versions", () => {
  it("compares numerically and suggests the next one", () => {
    expect(isLaterVersion("1.10", "1.9")).toBe(true);
    expect(isLaterVersion("2.0", "1.9")).toBe(true);
    expect(isLaterVersion("1.2", "1.2")).toBe(false);
    expect(isLaterVersion("0.9", "1.0")).toBe(false);
    expect(nextTermsVersion("0.2")).toBe("0.3");
  });
});
