import { describe, expect, it } from "vitest";
import { MAX_EMAIL_COPIES, parseEmailCopies } from "./email-copies";

describe("parseEmailCopies", () => {
  it("reads several addresses, once each", () => {
    expect(parseEmailCopies(" A@x.re, b@y.re;a@x.re\nc@z.re ")).toEqual([
      "a@x.re",
      "b@y.re",
      "c@z.re",
    ]);
  });
  it("refuses the whole field when one address is wrong, missing or a placeholder", () => {
    for (const v of ["", "  ", "a@x.re, nope", "client-1@sans-email.invalid", null]) {
      expect(parseEmailCopies(v)).toBeNull();
    }
  });
  it("stops at the maximum", () => {
    const many = Array.from({ length: MAX_EMAIL_COPIES + 1 }, (_, i) => `a${i}@x.re`);
    expect(parseEmailCopies(many.slice(1).join(","))).toHaveLength(MAX_EMAIL_COPIES);
    expect(parseEmailCopies(many.join(","))).toBeNull();
  });
});
