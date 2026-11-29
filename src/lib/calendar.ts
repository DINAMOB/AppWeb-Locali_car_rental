// Month grids for the site's own date pickers (DateTimeField, DateField). Pure: days are
// agency calendar days "YYYY-MM-DD", handled at noon UTC so no time zone shifts them.

export type Day = string; // "YYYY-MM-DD", agency calendar day

export const toDate = (day: Day) => new Date(`${day}T12:00:00Z`);
export const addDays = (day: Day, n: number): Day =>
  new Date(toDate(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const monthOf = (day: Day) => day.slice(0, 7);
export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Same day of the month, clamped to the target month's length. */
export const sameDayIn = (day: Day, month: string): Day => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(Number(day.slice(8)), last)).padStart(2, "0")}`;
};
export const isDay = (v: string | undefined): v is Day => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Same day `n` years later (earlier when negative); 29 February becomes the 28th. */
export const shiftYears = (day: Day, n: number): Day =>
  sameDayIn(day, `${String(Number(day.slice(0, 4)) + n).padStart(4, "0")}${day.slice(4, 7)}`);

/**
 * A picker bound: a day "YYYY-MM-DD", or relative to today, read in the browser at the agency:
 * "today", "today-16y" (a birth date at least 16 years back), "today+20y".
 */
export type DayBound = string;

export function resolveDay(bound: DayBound | undefined, today: Day): Day | undefined {
  if (!bound) return undefined;
  if (isDay(bound)) return bound;
  const m = /^today(?:([+-])(\d{1,3})y)?$/.exec(bound);
  if (!m || !isDay(today)) return undefined;
  return m[1] ? shiftYears(today, (m[1] === "-" ? -1 : 1) * Number(m[2])) : today;
}

/** Years before and after today offered when a field has no bound. */
export const DEFAULT_YEARS_BACK = 100;
export const DEFAULT_YEARS_AHEAD = 30;

/** Years of the picker's list, latest first: the bounds, else wide enough for any document. */
export function yearList(today: Day, shownMonth: string, minDay?: Day, maxDay?: Day): number[] {
  const thisYear = Number(today.slice(0, 4)) || Number(shownMonth.slice(0, 4));
  const shown = Number(shownMonth.slice(0, 4)) || thisYear;
  const first = minDay
    ? Number(minDay.slice(0, 4))
    : Math.min(thisYear - DEFAULT_YEARS_BACK, shown);
  const last = maxDay
    ? Number(maxDay.slice(0, 4))
    : Math.max(thisYear + DEFAULT_YEARS_AHEAD, shown);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => last - i);
}

/** Weeks of the month, Monday first; null pads the first and last week. */
export function monthWeeks(month: string): (Day | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (Day | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
