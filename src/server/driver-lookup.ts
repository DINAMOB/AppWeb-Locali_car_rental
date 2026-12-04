import "server-only";
import { endOrOpen, endsAfter } from "@/lib/open-end";
import { prisma } from "@/lib/prisma";

// "Who was driving this car at that time?": answer to a traffic fine notice, to designate the
// driver to ANTAI within 45 days (code de la route L121-6, docs/legal.md section 5). Staff only.

/** Bookings of the car within a day of the offence, so a car returned late or early shows too. */
const MARGIN_MS = 24 * 3_600_000;

export async function findDriversAt(plate: string, instant: Date) {
  const bookings = await prisma.booking.findMany({
    where: {
      vehicle: { plate },
      status: { in: ["CONFIRMED", "COMPLETED"] },
      startAt: { lte: new Date(instant.getTime() + MARGIN_MS) },
      ...endsAfter(new Date(instant.getTime() - MARGIN_MS), true),
    },
    orderBy: { startAt: "asc" },
    select: {
      id: true,
      reference: true,
      startAt: true,
      endAt: true,
      driverName: true,
      driverBirthDate: true,
      driverAddress: true,
      driverLicenseNumber: true,
      // Older bookings have no driver snapshot: fall back to the account, flagged in the page.
      user: { select: { name: true, licenseNumber: true } },
      vehicle: { select: { brand: true, model: true, plate: true } },
      // Actual handover and return times beat the booked ones.
      inspections: { select: { kind: true, createdAt: true }, orderBy: { createdAt: "asc" } },
    },
  });
  return bookings.map((b) => {
    const pickup = b.inspections.find((i) => i.kind === "PICKUP")?.createdAt ?? null;
    const returned = b.inspections.find((i) => i.kind === "RETURN")?.createdAt ?? null;
    const within = (from: Date, to: Date) => from <= instant && instant < to;
    // Booked period or actual one: a report typed in late would otherwise hide the driver.
    // Both are shown, staff decides.
    const atOffence =
      within(b.startAt, endOrOpen(b.endAt)) ||
      (pickup !== null && within(pickup, returned ?? endOrOpen(b.endAt)));
    return { ...b, pickup, returned, atOffence };
  });
}
