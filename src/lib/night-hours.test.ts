import { describe, expect, it } from "vitest";
import { isNightTime, needsNightApproval } from "./night-hours";
import { agencyDateTime } from "./rental-search";

const at = (time: string, day = "2027-01-15") => agencyDateTime(day, time)!;

describe("night hours at the agency (D62)", () => {
  it.each([
    ["18:59", false],
    ["19:00", true],
    ["23:45", true],
    ["00:00", true],
    ["06:59", true],
    ["07:00", false],
    ["12:00", false],
  ])("%s: %s", (time, night) => expect(isNightTime(at(time))).toBe(night));

  it("asks for the agency when either end is at night", () => {
    const end = "2027-01-17";
    expect(needsNightApproval({ start: at("09:00"), end: at("09:00", end) })).toBe(false);
    expect(needsNightApproval({ start: at("20:00"), end: at("09:00", end) })).toBe(true);
    expect(needsNightApproval({ start: at("09:00"), end: at("05:30", end) })).toBe(true);
  });
});
