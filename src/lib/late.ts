/**
 * How late a car is, in the unit staff thinks in: minutes under an hour, hours up to two days,
 * then days. Whole units passed, one at least. Pure.
 */
export function lateParts(
  dueAt: Date,
  now: Date,
): { unit: "minutes" | "hours" | "days"; count: number } {
  const minutes = Math.max(1, Math.floor((now.getTime() - dueAt.getTime()) / 60_000));
  if (minutes < 60) return { unit: "minutes", count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: "hours", count: hours };
  return { unit: "days", count: Math.floor(hours / 24) };
}
