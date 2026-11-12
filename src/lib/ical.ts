// iCalendar (RFC 5545) text, for the feed staff subscribe to from Google Calendar. Pure.

export type CalendarEvent = { uid: string; summary: string; url?: string } & (
  { start: Date; end: Date } | { day: string }
);

const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const compactDay = (day: string) => day.replaceAll("-", "");
const nextDay = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

const escapeText = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replace(/\r?\n/g, "\\n");

/** Lines of at most 75 bytes, continued with a leading space, never cutting a character. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
}

export function buildICalendar(name: string, events: CalendarEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Locali//Fleet calendar//FR",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeText(name)}`,
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp(now)}`,
      ...("day" in e
        ? [
            `DTSTART;VALUE=DATE:${compactDay(e.day)}`,
            `DTEND;VALUE=DATE:${compactDay(nextDay(e.day))}`,
          ]
        : [`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`]),
      `SUMMARY:${escapeText(e.summary)}`,
      ...(e.url ? [`URL:${e.url}`] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
