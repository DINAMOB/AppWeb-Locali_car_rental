import { describe, expect, it } from "vitest";
import { buildICalendar } from "./ical";

const NOW = new Date("2026-11-05T10:00:00.000Z");

describe("buildICalendar", () => {
  it("writes timed events in UTC and all-day events as dates", () => {
    const text = buildICalendar(
      "Locali",
      [
        {
          uid: "a@locali",
          summary: "Départ",
          start: new Date("2026-11-06T05:00:00Z"),
          end: new Date("2026-11-06T05:30:00Z"),
        },
        { uid: "b@locali", summary: "Contrôle", day: "2026-12-31" },
      ],
      NOW,
    );
    expect(text).toContain("DTSTART:20261106T050000Z\r\nDTEND:20261106T053000Z");
    expect(text).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101");
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("escapes separators, so a text cannot add a property", () => {
    const text = buildICalendar(
      "Locali",
      [{ uid: "a", summary: "a,b;c\\d\nEND:VEVENT", day: "2026-11-06" }],
      NOW,
    );
    expect(text).toContain("SUMMARY:a\\,b\\;c\\\\d\\nEND:VEVENT\r\n");
  });
  it("folds at 75 bytes without cutting an accented letter", () => {
    const text = buildICalendar(
      "Locali",
      [{ uid: "a", summary: "é".repeat(100), day: "2026-11-06" }],
      NOW,
    );
    for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const unfolded = text.replaceAll("\r\n ", "");
    expect(unfolded).toContain("SUMMARY:" + "é".repeat(100));
  });
});
