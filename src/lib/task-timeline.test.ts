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

const agenda: Agenda = {
  late: [task("a", "lateReturn", "2026-12-20")],
  today: [task("b", "departure", today)],
  upcoming: [{ day: "2026-12-30", tasks: [task("c", "return", "2026-12-30")] }],
};

describe("buildTimeline", () => {
  it("keeps only the headings with a task, in time order", () => {
    const { groups, counts } = buildTimeline(agenda, today, null);
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.key)])).toEqual([
      ["late", ["a"]],
      ["today", ["b"]],
      ["nextWeek", ["c"]],
    ]);
    expect(counts).toEqual({ departure: 1, return: 2, appointment: 0 });
  });

  it("filters, a car not back counting as a return", () => {
    const { groups } = buildTimeline(agenda, today, "return");
    expect(groups.flatMap((g) => g.tasks.map((t) => t.key))).toEqual(["a", "c"]);
  });
});
