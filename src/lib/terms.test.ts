import { describe, expect, it } from "vitest";
import { readTermsAcceptance, TERMS, TERMS_FIELD } from "./terms";

const NOW = new Date("2026-10-09T06:00:00Z");
const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("readTermsAcceptance", () => {
  it("records the current version and the time of acceptance", () => {
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: TERMS.version }), NOW)).toEqual({
      termsVersion: TERMS.version,
      termsAcceptedAt: NOW,
    });
  });

  it("rejects an unticked box", () => {
    expect(readTermsAcceptance(form({}), NOW)).toBeNull();
  });

  it("rejects a version other than the current one", () => {
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: "0.0" }), NOW)).toBeNull();
    expect(readTermsAcceptance(form({ [TERMS_FIELD]: "on" }), NOW)).toBeNull();
  });
});
