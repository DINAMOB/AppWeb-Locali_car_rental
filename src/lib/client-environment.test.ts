import { describe, expect, it } from "vitest";
import { activeSiteMessage, seasonPlace } from "./client-environment";

const NOW = new Date("2026-12-24T10:00:00Z");
const row = (o: Partial<Parameters<typeof activeSiteMessage>[0]> = {}) => ({
  siteMessageFr: "Joyeux Noël",
  siteMessageEn: "Merry Christmas",
  siteMessageTone: "INFO" as const,
  siteMessageUntil: null,
  ...o,
});

describe("activeSiteMessage", () => {
  it("gives the message of the language, French when the other is empty", () => {
    expect(activeSiteMessage(row(), "en", NOW)?.text).toBe("Merry Christmas");
    expect(activeSiteMessage(row({ siteMessageEn: "  " }), "en", NOW)?.text).toBe("Joyeux Noël");
    expect(activeSiteMessage(row(), "fr", NOW)?.text).toBe("Joyeux Noël");
  });

  it("gives nothing once its end has passed, or when empty", () => {
    expect(activeSiteMessage(row({ siteMessageUntil: NOW }), "fr", NOW)).toBeNull();
    expect(
      activeSiteMessage(row({ siteMessageUntil: new Date("2026-12-26T00:00:00Z") }), "fr", NOW),
    ).not.toBeNull();
    expect(
      activeSiteMessage(row({ siteMessageFr: null, siteMessageEn: null }), "fr", NOW),
    ).toBeNull();
  });
});

describe("seasonPlace", () => {
  it.each([
    ["/fr", "full"],
    ["/fr/cars/abc", "full"],
    ["/en/account", "full"],
    ["/fr/book/abc", "quiet"],
    ["/fr/sign-in", "quiet"],
    ["/fr/account/profile", "quiet"],
    ["/fr/account/bookings/abc/contract", "quiet"],
    ["/fr/admin", "quiet"],
    ["/fr/admin/bookings/abc", "quiet"],
    ["/en/developer/x", "quiet"],
    ["/fr/maintenance", "none"],
  ])("%s: %s", (path, place) => expect(seasonPlace(path)).toBe(place));
});
