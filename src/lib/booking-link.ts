// The rental period travels in the URL (?start=&startTime=&end=&endTime=, read by
// parseRentalSearch) from the vehicle page to the booking page, and back.

export const PERIOD_PARAMS = ["start", "startTime", "end", "endTime"] as const;

/** The period parameters present in `params`, other ones (filters) dropped. */
export function periodQuery(
  params: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const query: Record<string, string> = {};
  for (const key of PERIOD_PARAMS) {
    const value = params[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) query[key] = first;
  }
  return query;
}
