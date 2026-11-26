import { describe, expect, it } from "vitest";
import { isPlainPersonName } from "./person-name";

describe("isPlainPersonName", () => {
  it("accepts ordinary names", () => {
    for (const n of ["Camille Test", "Jean-Marie N'Guyen", "Zoé d'Abadie", "Li"]) {
      expect(isPlainPersonName(n)).toBe(true);
    }
  });

  it("refuses links, addresses and phone numbers", () => {
    for (const n of [
      "Appelez le 0262 12 34 56",
      "Voir https://evil.example",
      "www.evil",
      "a@b.c",
      "locali-support.com",
      "x",
      "a".repeat(81),
    ]) {
      expect(isPlainPersonName(n)).toBe(false);
    }
  });
});
