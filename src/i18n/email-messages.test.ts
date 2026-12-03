import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

// build() (src/server/email-templates.ts) fills these keys of every email with the same values
// only: a placeholder it does not know is sent as a broken line (problem reports, 2026-12-03).
const BUILT_KEYS = ["subject", "title", "body", "button", "note"];
const BUILT_VALUES = new Set(["name", "reference", "email", "code", "date"]);

describe("email messages", () => {
  for (const [locale, messages] of Object.entries({ fr, en })) {
    it(`${locale}: build() knows every placeholder of the keys it fills`, () => {
      const unknown = Object.entries(messages.Email).flatMap(([kind, texts]) =>
        typeof texts === "object"
          ? BUILT_KEYS.flatMap((key) => {
              const text = (texts as Record<string, unknown>)[key];
              if (typeof text !== "string") return [];
              return [...text.matchAll(/\{(\w+)\}/g)]
                .map((m) => m[1])
                .filter((name) => !BUILT_VALUES.has(name))
                .map((name) => `${kind}.${key}: {${name}}`);
            })
          : [],
      );
      expect(unknown).toEqual([]);
    });
  }
});
