// Month calendar of a vehicle: places each booking or appointment as one bar per week, spanning
// the days it covers, on the first free lane (row) of that week. Pure: tests.

/** One day cell: agency midnight to midnight, [start, end). */
export type CalendarDay = { day: string; start: Date; end: Date };
export type CalendarEvent = { id: string; startAt: Date; endAt: Date };

export type WeekBar<E extends CalendarEvent> = {
  event: E;
  /** Columns 0-6 of the week it covers. */
  from: number;
  to: number;
  /** Begins in this week (round left end, show the start time) / ends in it. */
  starts: boolean;
  ends: boolean;
  /** Row under the day numbers, 0 first. */
  lane: number;
};

const covers = (e: CalendarEvent, d: CalendarDay) => e.startAt < d.end && e.endAt > d.start;

/** Bars of one week (7 days), earliest start first, each on the lowest lane that is free. */
export function weekBars<E extends CalendarEvent>(
  week: CalendarDay[],
  events: E[],
): { bars: WeekBar<E>[]; lanes: number } {
  const placed: WeekBar<E>[] = [];
  const sorted = [...events].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime() || b.endAt.getTime() - a.endAt.getTime(),
  );
  for (const event of sorted) {
    const cols = week.map((d, i) => (covers(event, d) ? i : -1)).filter((i) => i >= 0);
    if (cols.length === 0) continue;
    const from = cols[0];
    const to = cols[cols.length - 1];
    let lane = 0;
    while (placed.some((b) => b.lane === lane && b.from <= to && from <= b.to)) lane++;
    placed.push({
      event,
      from,
      to,
      lane,
      starts: event.startAt >= week[0].start,
      ends: event.endAt <= week[6].end,
    });
  }
  return { bars: placed, lanes: placed.reduce((n, b) => Math.max(n, b.lane + 1), 0) };
}
