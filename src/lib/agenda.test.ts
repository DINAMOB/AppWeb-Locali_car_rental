import { describe, expect, it } from "vitest";
import { buildAgenda, overdueReturns, rulerPosition, type AgendaBooking } from "./agenda";

const vehicle = { id: "v", brand: "Peugeot", model: "108", plate: "GE-102-AE" };
const booking = (over: Partial<AgendaBooking>): AgendaBooking => ({
  id: "b",
  reference: "LOC-AAAAAA",
  // 09:00 at the agency (UTC+4).
  startAt: new Date("2026-11-05T05:00:00Z"),
  endAt: new Date("2026-11-08T05:00:00Z"),
  pickedUp: false,
  returned: false,
  unconfirmed: false,
  vehicle,
  customer: { name: "Camille", phone: null },
  ...over,
});
const TODAY = "2026-11-05";

describe("buildAgenda", () => {
  it("lists today's departure, done once the handover report exists", () => {
    expect(buildAgenda([booking({})], [], TODAY, 7).today[0]).toMatchObject({
      kind: "departure",
      done: false,
    });
    expect(buildAgenda([booking({ pickedUp: true })], [], TODAY, 7).today[0].done).toBe(true);
  });
  it("cuts days at midnight in agency time, not UTC", () => {
    // 23:30 at the agency on the 5th is 19:30 UTC; 00:30 on the 6th is still the 5th in UTC.
    const lateEvening = booking({ startAt: new Date("2026-11-05T19:30:00Z") });
    const justAfterMidnight = booking({ startAt: new Date("2026-11-05T20:30:00Z") });
    expect(buildAgenda([lateEvening], [], TODAY, 7).today).toHaveLength(1);
    const next = buildAgenda([justAfterMidnight], [], TODAY, 7);
    expect(next.today).toHaveLength(0);
    expect(next.upcoming[0].day).toBe("2026-11-06");
  });
  it("puts the return of a later day in the upcoming list", () => {
    const { upcoming } = buildAgenda([booking({ pickedUp: true })], [], TODAY, 7);
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0]).toMatchObject({ day: "2026-11-08", tasks: [{ kind: "return" }] });
  });
  it("flags a car not picked up or not brought back", () => {
    const noShow = booking({ startAt: new Date("2026-11-03T05:00:00Z") });
    const notBack = booking({
      startAt: new Date("2026-11-01T05:00:00Z"),
      endAt: new Date("2026-11-04T05:00:00Z"),
      pickedUp: true,
    });
    expect(
      buildAgenda([noShow, notBack], [], TODAY, 7)
        .late.map((t) => t.kind)
        .sort(),
    ).toEqual(["lateDeparture", "lateReturn"]);
  });
  it("sorts by time and includes appointments", () => {
    const appointment = {
      id: "a",
      kind: "SERVICE",
      startAt: new Date("2026-11-05T04:00:00Z"),
      vehicle,
    };
    expect(buildAgenda([booking({})], [appointment], TODAY, 7).today.map((t) => t.kind)).toEqual([
      "appointment",
      "departure",
    ]);
  });
});

describe("rulerPosition", () => {
  // Réunion is UTC+4: 07:00 local = 03:00 UTC, 20:00 local = 16:00 UTC.
  it("places agency hours between 7:00 and 20:00", () => {
    expect(rulerPosition(new Date("2026-11-19T03:00:00Z"), "2026-11-19")).toBe(0);
    expect(rulerPosition(new Date("2026-11-19T16:00:00Z"), "2026-11-19")).toBe(1);
    expect(rulerPosition(new Date("2026-11-19T09:30:00Z"), "2026-11-19")).toBe(0.5);
  });
  it("clamps what falls outside the ruler", () => {
    expect(rulerPosition(new Date("2026-11-19T00:30:00Z"), "2026-11-19")).toBe(0);
    expect(rulerPosition(new Date("2026-11-19T19:00:00Z"), "2026-11-19")).toBe(1);
  });
});

describe("overdueReturns", () => {
  const now = new Date("2026-11-05T10:00:00Z");
  const due = (id: string, endAt: string, pickedUp: boolean) =>
    booking({ id, startAt: new Date("2026-11-01T05:00:00Z"), endAt: new Date(endAt), pickedUp });

  it("counts today's past their hour with the older ones, never a car that did not leave", () => {
    const agenda = buildAgenda(
      [
        due("today", "2026-11-05T09:00:00Z", true),
        due("older", "2026-11-04T05:00:00Z", true),
        due("later", "2026-11-05T12:00:00Z", true),
        due("neverLeft", "2026-11-05T09:00:00Z", false),
      ],
      [],
      TODAY,
      7,
    );
    const late = overdueReturns(agenda, now);
    expect(late.map((i) => i.kind !== "appointment" && i.booking.id)).toEqual(["older", "today"]);
    expect(late.every((i) => i.kind === "lateReturn")).toBe(true);
  });
});
