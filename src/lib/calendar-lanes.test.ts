import { describe, expect, it } from "vitest";
import { monthGrid } from "./appointments";
import { weekBars } from "./calendar-lanes";

// November 2026: the week of Monday 16 to Sunday 22 is the 4th row of the grid.
const week = monthGrid("2026-11").weeks[3];
const at = (iso: string) => new Date(iso);

describe("weekBars", () => {
  it("one bar per event, spanning its days, with its true start and end", () => {
    const rental = {
      id: "r",
      startAt: at("2026-11-18T06:00:00Z"),
      endAt: at("2026-11-24T06:00:00Z"),
    };
    const { bars, lanes } = weekBars(week, [rental]);
    expect(lanes).toBe(1);
    expect(bars[0]).toMatchObject({ from: 2, to: 6, starts: true, ends: false, lane: 0 });
  });
  it("overlapping events go on separate lanes, back to back share one", () => {
    const a = { id: "a", startAt: at("2026-11-16T06:00:00Z"), endAt: at("2026-11-18T06:00:00Z") };
    const b = { id: "b", startAt: at("2026-11-17T06:00:00Z"), endAt: at("2026-11-19T06:00:00Z") };
    const c = { id: "c", startAt: at("2026-11-20T06:00:00Z"), endAt: at("2026-11-21T06:00:00Z") };
    const { bars, lanes } = weekBars(week, [a, b, c]);
    expect(lanes).toBe(2);
    expect(bars.find((x) => x.event.id === "b")?.lane).toBe(1);
    expect(bars.find((x) => x.event.id === "c")?.lane).toBe(0);
  });
  it("an event outside the week is left out", () => {
    const later = {
      id: "l",
      startAt: at("2026-11-25T06:00:00Z"),
      endAt: at("2026-11-26T06:00:00Z"),
    };
    expect(weekBars(week, [later]).bars).toEqual([]);
  });
});
