/**
 * Date + time as shown in booking lists. hourCycle h23 = 24-hour clock in every language
 * (English would otherwise show "9:00 AM"). Time zone comes from src/i18n/request.ts.
 */
export const DATE_TIME_FORMAT = {
  dateStyle: "medium",
  timeStyle: "short",
  hourCycle: "h23",
} as const satisfies Intl.DateTimeFormatOptions;
