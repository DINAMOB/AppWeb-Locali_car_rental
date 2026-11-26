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
