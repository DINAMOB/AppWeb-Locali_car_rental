import { describe, expect, it } from "vitest";
import { lapseCutoff, lapsesAt } from "./booking-lapse";

describe("booking lapse", () => {
  it("lapses one hour after the planned pick-up (CGL art. 11), not before", () => {
    const start = new Date("2026-11-20T05:00:00Z");
    expect(lapsesAt(start)).toEqual(new Date("2026-11-20T06:00:00Z"));
    // One minute before: still held; one minute after: lapsed.
    expect(start < lapseCutoff(new Date("2026-11-20T05:59:00Z"))).toBe(false);
    expect(start < lapseCutoff(new Date("2026-11-20T06:01:00Z"))).toBe(true);
  });
});
