import { describe, expect, it } from "vitest";
import { parseProblemReport, safePagePath } from "./problem-report";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("safePagePath", () => {
  it("keeps a path of this site and refuses anything else", () => {
    expect(safePagePath("/fr/admin/bookings?q=1")).toBe("/fr/admin/bookings?q=1");
    expect(safePagePath("https://evil.example")).toBe("/");
    expect(safePagePath("//evil.example")).toBe("/");
    expect(safePagePath("/a b")).toBe("/");
  });
});

describe("parseProblemReport", () => {
  it("needs a description of a few words", () => {
    expect(parseProblemReport(form({ description: "bug" }))).toEqual({
      ok: false,
      error: "descriptionTooShort",
    });
  });

  it("reads the description, the page and the context", () => {
    expect(
      parseProblemReport(
        form({
          description: " Le bouton ne marche pas.\r\nSur iPhone. ",
          page: "/fr/admin",
          context: "390x844",
        }),
      ),
    ).toEqual({
      ok: true,
      value: {
        page: "/fr/admin",
        description: "Le bouton ne marche pas.\nSur iPhone.",
        context: "390x844",
      },
    });
  });
});
