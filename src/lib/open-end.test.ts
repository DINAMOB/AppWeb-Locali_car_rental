import { describe, expect, it } from "vitest";
import { bookingPhase } from "./booking-status";
import { formatDateTimeRange, intlFormatter } from "./date-format";
import { endOrOpen, OPEN_END } from "./open-end";
import { joinPersonName } from "./person-name";
import { isRateable } from "./rating";

const NOW = new Date("2026-12-04T10:00:00Z");
const START = new Date("2026-12-01T06:00:00Z");
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

describe("open-ended courtesy booking (SAV)", () => {
  it("never ends when compared", () => {
    expect(endOrOpen(null)).toBe(OPEN_END);
    expect(endOrOpen(START)).toBe(START);
    expect(endOrOpen(null) > new Date("2100-01-01")).toBe(true);
  });

  it("is out, never overdue, while the car is away", () => {
    const b = { status: "CONFIRMED" as const, startAt: START, endAt: null, returned: false };
    expect(bookingPhase({ ...b, pickedUp: true }, NOW, dayOf)).toBe("ongoing");
  });

  it("cannot be rated before its reception", () => {
    expect(
      isRateable({ status: "CONFIRMED", endAt: null, inspections: [{ kind: "PICKUP" }] }, NOW),
    ).toBe(false);
  });

  it("shows the open-end text in a date range", () => {
    const text = formatDateTimeRange(intlFormatter("fr", "Indian/Reunion"), START, "Indéterminée");
    expect(text.endsWith(" – Indéterminée")).toBe(true);
  });
});

describe("joinPersonName", () => {
  it("keeps first and last name as one", () => {
    expect(joinPersonName(" Jean ", "  Dupont ")).toBe("Jean Dupont");
  });

  it("is empty when either part is missing", () => {
    expect(joinPersonName("Jean", " ")).toBe("");
    expect(joinPersonName("", "Dupont")).toBe("");
  });
});
