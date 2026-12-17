import { describe, expect, it } from "vitest";
import { readOnlineDraft } from "./online-draft";

const NOW = new Date("2026-12-11T10:00:00Z");
const CAR = "66666666-7777-4888-9999-000000000000";
const draft = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    path: `/book/${CAR}?start=2026-12-20&startTime=09:00`,
    vehicle: "Peugeot 208",
    start: "2026-12-20T05:00:00.000Z",
    end: "2026-12-22T05:00:00.000Z",
    savedAt: "2026-12-10T10:00:00.000Z",
    ...over,
  });

describe("readOnlineDraft", () => {
  it("offers a recent draft that has not started", () => {
    expect(readOnlineDraft(draft(), NOW)?.vehicle).toBe("Peugeot 208");
  });

  it("forgets a draft already started or too old", () => {
    expect(readOnlineDraft(draft({ start: "2026-12-11T09:00:00.000Z" }), NOW)).toBeNull();
    // Within the preparation time of an online order (1 h 30): no longer orderable.
    expect(readOnlineDraft(draft({ start: "2026-12-11T11:00:00.000Z" }), NOW)).toBeNull();
    expect(readOnlineDraft(draft({ start: "2026-12-11T12:00:00.000Z" }), NOW)?.vehicle).toBe(
      "Peugeot 208",
    );
    expect(readOnlineDraft(draft({ savedAt: "2026-11-20T10:00:00.000Z" }), NOW)).toBeNull();
  });

  it("never opens another address", () => {
    expect(readOnlineDraft(draft({ path: "https://evil.example/book" }), NOW)).toBeNull();
    expect(readOnlineDraft(draft({ path: "//evil.example" }), NOW)).toBeNull();
    expect(readOnlineDraft(draft({ path: "/admin/users" }), NOW)).toBeNull();
  });

  it("ignores what is not a draft", () => {
    expect(readOnlineDraft(null, NOW)).toBeNull();
    expect(readOnlineDraft("{", NOW)).toBeNull();
    expect(readOnlineDraft('"text"', NOW)).toBeNull();
  });
});
