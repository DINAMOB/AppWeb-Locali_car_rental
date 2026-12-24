// The staff task list (/admin/tasks): every task in time order, under headings like a file
// download list ("Today", "Tomorrow", "Later this week"…). Pure: the page and the tests.

import type { Agenda, AgendaTask } from "./agenda";
import { agencyDayAndTime } from "./rental-search";

/** Filter of the list. A key not handed over counts as a departure, a car not back as a return. */
export const TASK_FILTERS = ["departure", "return", "appointment"] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

/** Headings, in the order shown. */
export const TIMELINE_GROUPS = [
  "late",
  "today",
  "tomorrow",
  "thisWeek",
  "nextWeek",
  "thisMonth",
  "later",
] as const;
export type TimelineGroup = (typeof TIMELINE_GROUPS)[number];

export function taskFilter(task: AgendaTask): TaskFilter {
  if (task.kind === "appointment") return "appointment";
  return task.kind === "departure" || task.kind === "lateDeparture" ? "departure" : "return";
}

const DAY_MS = 86_400_000;
const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
/** Monday of the week of `day` (weeks start on Monday, as in France). */
const monday = (day: string) => shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7));

/** Heading of a day to come, `today` and `day` as YYYY-MM-DD at the agency. */
export function timelineGroup(day: string, today: string): TimelineGroup {
  if (day <= today) return "today";
  if (day === shiftDay(today, 1)) return "tomorrow";
  const nextMonday = shiftDay(monday(today), 7);
  if (day < nextMonday) return "thisWeek";
  if (day < shiftDay(nextMonday, 7)) return "nextWeek";
  if (day.slice(0, 7) === today.slice(0, 7)) return "thisMonth";
  return "later";
}

export type Timeline = {
  /** Tasks per filter, before filtering: a filter with none is not offered. */
  counts: Record<TaskFilter, number>;
  /** Only the headings that have a task. */
  groups: { key: TimelineGroup; tasks: AgendaTask[] }[];
};

/**
 * "Late" holds only today's tasks whose time has passed and that are not done (owner request
 * 2026-12-24): what was missed on an earlier day is not on this list (the dashboard's "To handle"
 * tab keeps it).
 */
export function buildTimeline(
  agenda: Agenda,
  today: string,
  now: Date,
  filter: TaskFilter | null,
): Timeline {
  const all = [...agenda.today, ...agenda.upcoming.flatMap((d) => d.tasks)];
  const counts = { departure: 0, return: 0, appointment: 0 };
  for (const task of all) counts[taskFilter(task)] += 1;
  const shown = filter ? all.filter((t) => taskFilter(t) === filter) : all;
  const late = new Set(agenda.today.filter((t) => !t.done && t.at < now));
  const byGroup = Object.groupBy(shown, (t) =>
    late.has(t) ? "late" : timelineGroup(agencyDayAndTime(t.at).day, today),
  );
  return {
    counts,
    groups: TIMELINE_GROUPS.flatMap((key) => {
      const tasks = byGroup[key];
      return tasks?.length ? [{ key, tasks }] : [];
    }),
  };
}
