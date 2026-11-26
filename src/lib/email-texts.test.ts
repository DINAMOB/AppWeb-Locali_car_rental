import { describe, expect, it } from "vitest";
import fr from "../../messages/fr.json";
import {
  allowedEmailValues,
  checkEmailText,
  COMMON_EMAIL_PAGE,
  EMAIL_KINDS,
  emailPageKeys,
  emailPlaceholders,
  mergeEmailTexts,
} from "./email-texts";

describe("emailPlaceholders", () => {
  it("finds simple and plural values, not the words of a plural", () => {
    expect(
      emailPlaceholders("Du {start} au {end}, {days, plural, one {# jour} other {# jours}}."),
    ).toEqual(["days", "end", "start"]);
  });
});

describe("checkEmailText", () => {
  const def = ["name", "reference"];
  it("accepts new wording with fewer values", () => {
    expect(checkEmailText("Bonjour {name} !", def)).toEqual({ ok: true });
  });
  it("refuses a value the email does not provide", () => {
    expect(checkEmailText("Bonjour {prenom}", def)).toEqual({
      ok: false,
      error: "unknownValue",
      values: ["prenom"],
    });
  });
  it("refuses an empty or huge text", () => {
    expect(checkEmailText("   ", def)).toMatchObject({ error: "empty" });
    expect(checkEmailText("a".repeat(2001), def)).toMatchObject({ error: "tooLong" });
  });
});

describe("allowedEmailValues", () => {
  const defaults = new Map([
    ["verifyEmail.subject", "Confirmez votre adresse"],
    ["verifyEmail.title", "Bienvenue {name}"],
    ["bookingReceived.subject", "Réservation {reference} reçue"],
    ["bookingReceived.total", "Total : {total}"],
  ]);
  it("lets a subject use the values of its email's other main parts, and the name", () => {
    expect(allowedEmailValues("verifyEmail", "verifyEmail.subject", defaults)).toEqual(["name"]);
    expect(allowedEmailValues("bookingReceived", "bookingReceived.subject", defaults)).toEqual([
      "name",
      "reference",
    ]);
  });
  it("keeps a detail line to its own values", () => {
    expect(allowedEmailValues("bookingReceived", "bookingReceived.total", defaults)).toEqual([
      "total",
    ]);
  });
});

describe("emailPageKeys", () => {
  it("lists every email of the admin page in the French messages", () => {
    for (const kind of EMAIL_KINDS) {
      const keys = emailPageKeys(fr.Email, kind).map((k) => k.key);
      expect(keys, kind).toContain(`${kind}.subject`);
    }
  });
  it("gives the shared sentences on the common page", () => {
    expect(emailPageKeys(fr.Email, COMMON_EMAIL_PAGE).map((k) => k.key)).toContain("footer");
  });
});

describe("mergeEmailTexts", () => {
  it("replaces only known keys", () => {
    const merged = mergeEmailTexts(fr.Email, {
      "verifyEmail.subject": "Nouveau sujet",
      footer: "Pied",
      "nope.subject": "x",
      "verifyEmail.nope": "x",
    });
    expect(merged.verifyEmail.subject).toBe("Nouveau sujet");
    expect(merged.footer).toBe("Pied");
    expect(merged.resetPassword.subject).toBe(fr.Email.resetPassword.subject);
    expect("nope" in merged).toBe(false);
    expect("nope" in merged.verifyEmail).toBe(false);
  });
});
