import { describe, expect, it } from "vitest";
import { knownEnd, OPEN_END } from "./open-end";
import {
  agencyMonth,
  coversDay,
  monthGrid,
  parseAppointmentForm,
  parseMonth,
  shiftMonth,
} from "./appointments";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};
const ok = {
  kind: "TECHNICAL_INSPECTION",
  startDate: "2026-11-12",
  startTime: "08:00",
  endDate: "2026-11-12",
  endTime: "12:00",
  notes: " Contrôle auto Saint-Denis ",
};

describe("parseAppointmentForm", () => {
  it("reads agency times as instants", () => {
    expect(parseAppointmentForm(form(ok))).toEqual({
      ok: true,
      value: {
        kind: "TECHNICAL_INSPECTION",
        startAt: new Date("2026-11-12T04:00:00Z"),
        endAt: new Date("2026-11-12T08:00:00Z"),
        notes: "Contrôle auto Saint-Denis",
      },
    });
  });
  it("takes an unknown end, whatever the end fields say", () => {
    const parsed = parseAppointmentForm(form({ ...ok, openEnd: "on", endDate: "", endTime: "" }));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.endAt).toEqual(OPEN_END);
    expect(knownEnd(parsed.value.endAt)).toBeNull();
  });
  it("refuses an unknown kind and an end not after the start", () => {
    expect(parseAppointmentForm(form({ ...ok, kind: "PARTY" }))).toEqual({
      ok: false,
      error: "invalidForm",
    });
    expect(parseAppointmentForm(form({ ...ok, endTime: "08:00" }))).toEqual({
      ok: false,
      error: "invalidDates",
    });
    expect(parseAppointmentForm(form({ ...ok, endDate: "" })).ok).toBe(false);
  });
});

describe("month calendar", () => {
  it("navigates months", () => {
    expect(parseMonth("2026-11")).toBe("2026-11");
    expect(parseMonth("2026-13")).toBeNull();
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(agencyMonth(new Date("2026-10-31T20:30:00Z"))).toBe("2026-11");
  });
  it("builds Monday-first weeks with padding days", () => {
    const { weeks, from, to } = monthGrid("2026-11"); // 1 Nov 2026 is a Sunday
    expect(weeks[0][0].day).toBe("2026-10-26");
    expect(weeks[0][6]).toMatchObject({ day: "2026-11-01", inMonth: true });
    expect(weeks.at(-1)!.at(-1)!.day).toBe("2026-12-06");
    expect(from).toEqual(new Date("2026-10-25T20:00:00Z"));
    expect(to).toEqual(new Date("2026-12-06T20:00:00Z"));
  });
  it("covers a day only when the period touches it", () => {
    const day = monthGrid("2026-11").weeks[1][0]; // Monday 2 Nov, agency time
    const at = (iso: string) => new Date(iso);
    expect(
      coversDay({ startAt: at("2026-11-01T05:00:00Z"), endAt: at("2026-11-02T05:00:00Z") }, day),
    ).toBe(true);
    // Ends exactly at 00:00 agency time on 2 Nov: does not cover it.
    expect(
      coversDay({ startAt: at("2026-11-01T05:00:00Z"), endAt: at("2026-11-01T20:00:00Z") }, day),
    ).toBe(false);
  });
});
