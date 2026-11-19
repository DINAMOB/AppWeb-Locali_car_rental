import { describe, expect, it } from "vitest";
import { depositReminderDue } from "./deposit";

const startAt = new Date("2026-11-30T05:00:00Z");
const booking = (over: Partial<Parameters<typeof depositReminderDue>[0]> = {}) => ({
  status: "PENDING",
  depositStatus: "NONE" as const,
  startAt,
  depositReminders: 0,
  ...over,
});
const at = (iso: string) => new Date(iso);

describe("depositReminderDue", () => {
  it("waits for the online hold to open, five days before", () => {
    expect(depositReminderDue(booking(), at("2026-11-25T04:59:00Z"))).toBeNull();
    expect(depositReminderDue(booking(), at("2026-11-25T05:00:00Z"))).toBe(1);
    expect(
      depositReminderDue(booking({ depositReminders: 1 }), at("2026-11-27T00:00:00Z")),
    ).toBeNull();
  });

  it("sends the last one the day before, once, even if the first was never sent", () => {
    expect(depositReminderDue(booking({ depositReminders: 1 }), at("2026-11-29T05:00:00Z"))).toBe(
      2,
    );
    expect(depositReminderDue(booking(), at("2026-11-29T06:00:00Z"))).toBe(2);
    expect(
      depositReminderDue(booking({ depositReminders: 2 }), at("2026-11-29T06:00:00Z")),
    ).toBeNull();
  });

  it("without online hold, only reminds the day before", () => {
    expect(depositReminderDue(booking(), at("2026-11-26T00:00:00Z"), false)).toBeNull();
    expect(depositReminderDue(booking(), at("2026-11-29T06:00:00Z"), false)).toBe(2);
  });

  it("stays quiet once the deposit is in, the booking closed or the pick-up passed", () => {
    const now = at("2026-11-29T06:00:00Z");
    expect(
      depositReminderDue(booking({ status: "CONFIRMED", depositStatus: "HELD" }), now),
    ).toBeNull();
    expect(depositReminderDue(booking({ status: "CANCELLED" }), now)).toBeNull();
    expect(depositReminderDue(booking(), at("2026-11-30T06:00:00Z"))).toBeNull();
  });
});
