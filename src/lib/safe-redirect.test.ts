import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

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
