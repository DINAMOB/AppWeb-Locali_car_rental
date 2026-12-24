import { describe, expect, it } from "vitest";
import type { Agenda, AgendaTask } from "./agenda";
import { agencyDateTime } from "./rental-search";
import { buildTimeline, timelineGroup } from "./task-timeline";

// Thursday 24 December 2026.
const today = "2026-12-24";

describe("timelineGroup", () => {
  it("names the days like a download list, weeks from Monday", () => {
    expect(timelineGroup("2026-12-24", today)).toBe("today");
    expect(timelineGroup("2026-12-25", today)).toBe("tomorrow");
    expect(timelineGroup("2026-12-27", today)).toBe("thisWeek"); // Sunday
    expect(timelineGroup("2026-12-28", today)).toBe("nextWeek"); // Monday
    expect(timelineGroup("2027-01-03", today)).toBe("nextWeek");
    expect(timelineGroup("2027-01-04", today)).toBe("later");
    expect(timelineGroup("2026-12-15", "2026-12-01")).toBe("thisMonth");
  });
});

const vehicle = { id: "v", brand: "Peugeot", model: "208", plate: "AB-123-CD" };
const task = (key: string, kind: AgendaTask["kind"], day: string): AgendaTask =>
  kind === "appointment"
    ? {
        key,
        kind,
        at: agencyDateTime(day, "10:00")!,
        done: false,
        appointment: { id: key, kind: "GARAGE", startAt: agencyDateTime(day, "10:00")!, vehicle },
      }
    : {
        key,
        kind,
        at: agencyDateTime(day, "10:00")!,
        done: false,
        booking: {
          id: key,
          reference: "LOC-1",
          startAt: agencyDateTime(day, "10:00")!,
          endAt: null,
          pickedUp: false,
          returned: false,
          unconfirmed: false,
          vehicle,
          customer: { name: "A", phone: null },
        },
      };

// Noon at the agency.
const now = agencyDateTime(today, "12:00")!;
const at = (
  key: string,
  kind: "departure" | "return",
  day: string,
  time: string,
  done = false,
): AgendaTask => ({
  ...(task(key, kind, day) as AgendaTask & { kind: typeof kind }),
  at: agencyDateTime(day, time)!,
  done,
});

const agenda: Agenda = {
  late: [task("a", "lateReturn", "2026-12-20")],
  today: [
    at("b", "departure", today, "09:00"),
    at("d", "return", today, "08:00", true),
    at("e", "return", today, "15:00"),
  ],
  upcoming: [{ day: "2026-12-30", tasks: [task("c", "return", "2026-12-30")] }],
};

describe("buildTimeline", () => {
  it("late: today's missed tasks only, never an earlier day's; empty headings left out", () => {
    const { groups, counts } = buildTimeline(agenda, today, now, null);
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.key)])).toEqual([
      ["late", ["b"]],
      ["today", ["d", "e"]],
      ["nextWeek", ["c"]],
    ]);
    expect(counts).toEqual({ departure: 1, return: 3, appointment: 0 });
  });

  it("filters by kind", () => {
    const { groups } = buildTimeline(agenda, today, now, "return");
    expect(groups.flatMap((g) => g.tasks.map((t) => t.key))).toEqual(["d", "e", "c"]);
  });
});
