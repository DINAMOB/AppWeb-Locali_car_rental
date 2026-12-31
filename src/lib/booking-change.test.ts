import { describe, expect, it } from "vitest";
import {
  checkReschedule,
  checkVehicleChange,
  earlyReturnEnd,
  readNewDailyRate,
  repriceBooking,
} from "./booking-change";

const d = (iso: string) => new Date(iso);
const open = {
  status: "CONFIRMED",
  pickedUp: false,
  extended: false,
  startAt: d("2026-12-04T05:00:00Z"),
  endAt: d("2026-12-07T05:00:00Z"),
};

describe("repriceBooking", () => {
  it("keeps the agreed rate and discount percent on the new period", () => {
    const price = repriceBooking(
      { dailyRateCents: 4000, depositCents: 80000, discountPercent: 10 },
      { start: d("2026-12-01T09:00:00Z"), end: d("2026-12-04T09:00:00Z") },
    );
    expect(price).toEqual({ days: 3, totalCents: 10800, discountCents: 1200 });
  });
  it("counts every started day, like a booking", () => {
    const price = repriceBooking(
      { dailyRateCents: 4000, depositCents: 0, discountPercent: null },
      { start: d("2026-12-01T09:00:00Z"), end: d("2026-12-02T10:00:00Z") },
    );
    expect(price).toEqual({ days: 2, totalCents: 8000, discountCents: 0 });
  });
  it("prices the options on the new days, outside the discount (D47)", () => {
    const price = repriceBooking(
      {
        dailyRateCents: 4000,
        depositCents: 0,
        discountPercent: 10,
        deliveryFeeCents: 2000,
        options: [{ name: "Tente de toit", dailyRateCents: 1500 }],
      },
      { start: d("2026-12-01T09:00:00Z"), end: d("2026-12-04T09:00:00Z") },
    );
    expect(price).toEqual({ days: 3, totalCents: 10800 + 4500 + 2000, discountCents: 1200 });
  });
});

describe("checkReschedule", () => {
  const period = { start: d("2026-12-05T09:00:00Z"), end: d("2026-12-08T09:00:00Z") };
  it("allows new dates until the keys go out", () => {
    expect(checkReschedule(open, period)).toBeNull();
    expect(checkReschedule({ ...open, status: "PENDING" }, period)).toBeNull();
  });
  it("moves only the return once the car is out", () => {
    const out = { ...open, pickedUp: true };
    expect(checkReschedule(out, { start: open.startAt, end: period.end })).toBeNull();
  });
  it("refuses a new departure once out, closed, extended, or with the return before the departure", () => {
    expect(checkReschedule({ ...open, pickedUp: true }, period)).toBe("rescheduleStartFixed");
    expect(checkReschedule({ ...open, status: "CANCELLED" }, period)).toBe("rescheduleClosed");
    expect(checkReschedule({ ...open, extended: true }, period)).toBe("rescheduleExtended");
    // A courtesy car not invoiced yet still changes once extended (D80).
    const loan = { ...open, extended: true, billedToPartner: true };
    expect(checkReschedule(loan, { ...period, end: null })).toBeNull();
    expect(checkReschedule({ ...loan, invoiced: true }, period)).toBe("rescheduleExtended");
    expect(checkReschedule(open, { start: open.startAt, end: open.endAt })).toBe("rescheduleSame");
    // Same dates with a new daily rate: a change.
    expect(checkReschedule(open, { start: open.startAt, end: open.endAt }, true)).toBeNull();
    expect(checkReschedule(open, { start: period.end, end: period.start })).toBe(
      "rescheduleInvalid",
    );
  });
});

describe("checkReschedule without an end (SAV, D77)", () => {
  const unknown = { start: open.startAt, end: null };
  const loan = { ...open, billedToPartner: true };
  it("only for a courtesy car not invoiced yet, before or after the keys went out", () => {
    expect(checkReschedule(loan, unknown)).toBeNull();
    expect(checkReschedule({ ...loan, pickedUp: true }, unknown)).toBeNull();
    expect(checkReschedule(open, unknown)).toBe("rescheduleInvalid");
    expect(checkReschedule({ ...loan, invoiced: true }, unknown)).toBe("openEndInvoiced");
    expect(checkReschedule({ ...loan, returned: true }, unknown)).toBe("rescheduleClosed");
    expect(checkReschedule({ ...loan, endAt: null }, unknown)).toBe("rescheduleSame");
  });
});

describe("readNewDailyRate", () => {
  it("keeps the agreed rate when the field is empty or unchanged", () => {
    expect(readNewDailyRate("", "", 2900)).toEqual({ ok: true, value: null });
    expect(readNewDailyRate("29,00", "", 2900)).toEqual({ ok: true, value: null });
  });
  it("takes a new rate with its reason", () => {
    expect(readNewDailyRate("25", " regular customer ", 2900)).toEqual({
      ok: true,
      value: { dailyRateCents: 2500, note: "regular customer" },
    });
  });
  it("refuses a new rate without a reason, or a wrong amount", () => {
    expect(readNewDailyRate("25", "  ", 2900)).toEqual({ ok: false, error: "rateNoteRequired" });
    expect(readNewDailyRate("abc", "x", 2900)).toEqual({ ok: false, error: "invalidRate" });
    expect(readNewDailyRate("0", "x", 2900)).toEqual({ ok: false, error: "invalidRate" });
  });
});

describe("earlyReturnEnd", () => {
  const booking = { startAt: d("2026-01-01T09:00:00Z"), endAt: d("2027-01-01T09:00:00Z") };
  it("ends a rental brought back before its planned end now", () => {
    const now = d("2026-03-10T15:00:00Z");
    expect(earlyReturnEnd(booking, now)).toEqual(now);
  });
  it("keeps the planned dates when back on time, late, or before the start", () => {
    expect(earlyReturnEnd(booking, d("2027-01-02T09:00:00Z"))).toBeNull();
    expect(earlyReturnEnd(booking, d("2025-12-31T09:00:00Z"))).toBeNull();
  });
});

describe("checkVehicleChange", () => {
  const booking = {
    status: "CONFIRMED",
    pickedUp: false,
    extended: false,
    vehicleId: "a",
    youngDriver: false,
  };
  const car = { id: "b", youngDriverDepositCents: null };

  it("allows another car before the keys go out", () => {
    expect(checkVehicleChange(booking, car)).toBeNull();
  });

  it("refuses once the car is out, after an extension, or a closed booking", () => {
    expect(checkVehicleChange({ ...booking, pickedUp: true }, car)).toBe("rescheduleClosed");
    expect(checkVehicleChange({ ...booking, extended: true }, car)).toBe("rescheduleExtended");
    expect(checkVehicleChange({ ...booking, status: "CANCELLED" }, car)).toBe("rescheduleClosed");
  });

  it("refuses the same car", () => {
    expect(checkVehicleChange(booking, { ...car, id: "a" })).toBe("vehicleChangeSame");
  });

  it("keeps a young driver on cars that take young drivers", () => {
    const young = { ...booking, youngDriver: true };
    expect(checkVehicleChange(young, car)).toBe("vehicleChangeYoungDriver");
    expect(checkVehicleChange(young, { ...car, youngDriverDepositCents: 120_000 })).toBeNull();
  });
});
