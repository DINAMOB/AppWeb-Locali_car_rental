import { describe, expect, it } from "vitest";
import { CANCEL_REASONS, MAX_NOTE_LENGTH, parseReason } from "./admin-action";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};

describe("parseReason", () => {
  it("reads a listed reason, note optional", () => {
    expect(parseReason(form({ reason: "paymentMissing" }), CANCEL_REASONS)).toEqual({
      ok: true,
      reason: "paymentMissing",
      note: null,
    });
    expect(
      parseReason(form({ reason: "customerRequest", note: "  Par téléphone " }), CANCEL_REASONS),
    ).toEqual({
      ok: true,
      reason: "customerRequest",
      note: "Par téléphone",
    });
  });
  it("needs a note with other", () => {
    expect(parseReason(form({ reason: "other", note: " " }), CANCEL_REASONS)).toEqual({
      ok: false,
      error: "noteRequired",
    });
  });
  it("refuses unknown reasons and long notes", () => {
    expect(parseReason(form({ reason: "expired" }), CANCEL_REASONS).ok).toBe(false);
    expect(parseReason(form({}), CANCEL_REASONS).ok).toBe(false);
    const long = "x".repeat(MAX_NOTE_LENGTH + 1);
    expect(parseReason(form({ reason: "customerRequest", note: long }), CANCEL_REASONS).ok).toBe(
      false,
    );
  });
});
