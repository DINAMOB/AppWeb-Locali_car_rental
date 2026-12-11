import { describe, expect, it } from "vitest";
import { queryInLocale, safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirectPath("/fr/account/bookings", "/fr")).toBe("/fr/account/bookings");
  });

  it("falls back on external or malformed targets", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "account",
    ]) {
      expect(safeRedirectPath(bad, "/fr")).toBe("/fr");
    }
  });
  it("refuses control characters and backslashes that browsers strip or turn into slashes", () => {
    expect(safeRedirectPath("/\t/evil.example", "/fr")).toBe("/fr");
    expect(safeRedirectPath("/\n/evil.example", "/fr")).toBe("/fr");
    expect(safeRedirectPath("/\\evil.example", "/fr")).toBe("/fr");
    expect(safeRedirectPath("/fr/cars?x=1#top", "/fr")).toBe("/fr/cars?x=1#top");
  });
});

describe("queryInLocale", () => {
  const locales = ["fr", "en"];
  it("moves the after-sign-in page to the language chosen", () => {
    expect(queryInLocale("next=%2Ffr%2Faccount%2Fbookings", "en", locales)).toBe(
      "next=%2Fen%2Faccount%2Fbookings",
    );
    expect(queryInLocale("next=%2Fen&x=1", "fr", locales)).toBe("next=%2Ffr&x=1");
    expect(queryInLocale("next=%2Fen%3Fq%3D1", "fr", locales)).toBe("next=%2Ffr%3Fq%3D1");
  });
  it("leaves any other query as it is", () => {
    expect(queryInLocale("start=2026-12-20&end=2026-12-23", "en", locales)).toBe(
      "start=2026-12-20&end=2026-12-23",
    );
    expect(queryInLocale("next=%2Ffr%2Faccount", "fr", locales)).toBe("next=%2Ffr%2Faccount");
    expect(queryInLocale("next=%2Ffrance", "en", locales)).toBe("next=%2Ffrance");
    expect(queryInLocale("next=%2Fde%2Fx", "en", locales)).toBe("next=%2Fde%2Fx");
  });
});
