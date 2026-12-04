/**
 * Date + time as shown everywhere: "4 déc. 2026 14:59", "Dec 4, 2026 14:59". The date and the time
 * are formatted apart and joined by a space: Intl puts a comma between them, which the owner does
 * not want. hourCycle h23 = 24-hour clock in every language (English would otherwise show
 * "9:00 AM"). Time zone comes from src/i18n/request.ts, or from the formatter given.
 */
const DATE_PART = { dateStyle: "medium" } as const satisfies Options;
const TIME_PART = {
  timeStyle: "short",
  hourCycle: "h23",
} as const satisfies Options;

/** next-intl's format (useFormatter, getFormatter, createFormatter) or intlFormatter below. */
/** Only what this file asks for, so next-intl's narrower option type fits. */
type Options = {
  dateStyle?: "short" | "medium";
  timeStyle?: "short" | "medium";
  hourCycle?: "h23";
};
type DateFormatter = { dateTime: (value: Date, options: Options) => string };

/** A string is shown as given: the "open end" text of a courtesy car not back yet (src/lib/open-end.ts). */
export function formatDateTime(format: DateFormatter, value: Date | string): string {
  if (typeof value === "string") return value;
  return `${format.dateTime(value, DATE_PART)} ${format.dateTime(value, TIME_PART)}`;
}

/** "4 déc. 2026 10:00 – 6 déc. 2026 18:00"; on one day, "4 déc. 2026 10:00 – 18:00". */
export function formatDateTimeRange(
  format: DateFormatter,
  start: Date,
  end: Date | string,
): string {
  if (typeof end === "string") return `${formatDateTime(format, start)} – ${end}`;
  const sameDay = format.dateTime(start, DATE_PART) === format.dateTime(end, DATE_PART);
  const to = sameDay ? format.dateTime(end, TIME_PART) : formatDateTime(format, end);
  return `${formatDateTime(format, start)} – ${to}`;
}

/** Same, with seconds (several audit lines can share a minute), short date. */
export function formatDateTimeSeconds(format: DateFormatter, value: Date): string {
  return `${format.dateTime(value, { dateStyle: "short" })} ${format.dateTime(value, {
    timeStyle: "medium",
    hourCycle: "h23",
  })}`;
}

/** A formatter for code outside next-intl (staff alerts): plain Intl, in the given zone. */
export function intlFormatter(locale: string, timeZone: string): DateFormatter {
  return {
    dateTime: (value, options) =>
      new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(value),
  };
}
