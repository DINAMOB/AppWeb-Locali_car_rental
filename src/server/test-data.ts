import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { platePattern } from "@/lib/admin-filters";
import { prisma } from "@/lib/prisma";
import {
  bookingPurgeRefusal,
  canMarkUser,
  userPurgeRefusal,
  vehiclePurgeRefusal,
  type PurgeCounts,
  type PurgeRefusal,
} from "@/lib/test-data";
import { logAudit, type AuditActor } from "./audit";
import { deleteObjects } from "./storage";
import { userIdsByPhone } from "./users";
import { deleteVehiclePhoto } from "./vehicle-photos";

// Test data purge (D48), developer only (requireDeveloper in the callers). A customer account,
// a car or a single booking marked as test data is deleted with everything linked to it, invoices and contracts
// included: real ones are kept for the legal retention period (docs/legal.md section 4), so
// nothing unmarked is ever purged. Files in storage are deleted after the commit.

type Tx = Prisma.TransactionClient;

const SEARCH_LIMIT = 20;

/** Customers (role CLIENT) by name, email or phone, for the /developer search. */
export async function searchTestUsers(q: string) {
  const query = q.trim();
  if (query.length < 2) return [];
  const byPhone = await userIdsByPhone(query);
  return prisma.user.findMany({
    where: {
      role: "CLIENT",
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        ...(byPhone.length > 0 ? [{ id: { in: byPhone } }] : []),
      ],
    },
    select: { id: true, name: true, email: true, phone: true, isTestData: true },
    orderBy: { name: "asc" },
    take: SEARCH_LIMIT,
  });
}

/** Cars by brand, model or plate, retired ones included. */
export function searchTestVehicles(q: string) {
  const query = q.trim();
  if (query.length < 2) return Promise.resolve([]);
  const plate = platePattern(query);
  return prisma.vehicle.findMany({
    where: {
      OR: [
        { brand: { contains: query, mode: "insensitive" } },
        { model: { contains: query, mode: "insensitive" } },
        { plate: { contains: query, mode: "insensitive" } },
        ...(plate ? [{ plate: { contains: plate } }] : []),
      ],
    },
    select: { id: true, brand: true, model: true, year: true, plate: true, isTestData: true },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
    take: SEARCH_LIMIT,
  });
}

/** Bookings by reference (LOC-XXXXXX, or a part of it), newest first. */
export function searchTestBookings(q: string) {
  const query = q.trim().toUpperCase().replace(/\s+/g, "");
  if (query.length < 3) return Promise.resolve([]);
  return prisma.booking.findMany({
    where: { reference: { contains: query } },
    select: {
      id: true,
      reference: true,
      startAt: true,
      endAt: true,
      status: true,
      isTestData: true,
      user: { select: { name: true } },
      vehicle: { select: { plate: true } },
    },
    orderBy: { startAt: "desc" },
    take: SEARCH_LIMIT,
  });
}

/** Marks (or unmarks) a customer account as test data. Staff accounts are refused. */
export async function setUserTestData(actor: AuditActor, userId: string, on: boolean) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!user || !canMarkUser(user)) return false;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isTestData: on } });
    await logAudit(
      actor,
      { action: on ? "testData.mark" : "testData.unmark", targetType: "user", targetId: userId },
      tx,
    );
  });
  return true;
}

export async function setVehicleTestData(actor: AuditActor, vehicleId: string, on: boolean) {
  const { count } = await prisma.vehicle.updateMany({
    where: { id: vehicleId },
    data: { isTestData: on },
  });
  if (count === 0) return false;
  await logAudit(actor, {
    action: on ? "testData.mark" : "testData.unmark",
    targetType: "vehicle",
    targetId: vehicleId,
  });
  return true;
}

export async function setBookingTestData(actor: AuditActor, bookingId: string, on: boolean) {
  const { count } = await prisma.booking.updateMany({
    where: { id: bookingId },
    data: { isTestData: on },
  });
  if (count === 0) return false;
  await logAudit(actor, {
    action: on ? "testData.mark" : "testData.unmark",
    targetType: "booking",
    targetId: bookingId,
  });
  return true;
}

/**
 * Bookings of a car that are real: neither the booking nor its customer is marked as test data.
 * They block its purge.
 */
function realBookingsOf(db: Tx | typeof prisma, vehicleId: string) {
  return db.booking.findMany({
    where: { vehicleId, isTestData: false, user: { isTestData: false } },
    select: { reference: true },
    orderBy: { startAt: "asc" },
  });
}

async function countsFor(
  db: Tx | typeof prisma,
  bookingIds: string[],
  extra: { photos?: Prisma.PhotoWhereInput[]; scans?: Prisma.ScannedDocumentWhereInput[] } = {},
): Promise<PurgeCounts> {
  const inBookings = { bookingId: { in: bookingIds } };
  const [invoices, contracts, payments, photos, scans] = await Promise.all([
    db.invoice.count({ where: inBookings }),
    db.rentalContract.count({ where: inBookings }),
    db.payment.count({ where: inBookings }),
    db.photo.count({
      where: {
        OR: [
          { inspection: inBookings },
          // Damage photos: counted with a test car (vehiclePhotos); a real car keeps its damages.
          ...(extra.photos ?? []),
        ],
      },
    }),
    db.scannedDocument.count({ where: { OR: [inBookings, ...(extra.scans ?? [])] } }),
  ]);
  return { bookings: bookingIds.length, invoices, contracts, payments, photos, scans };
}

const vehiclePhotos = (vehicleId: string): Prisma.PhotoWhereInput[] => [
  { damage: { vehicleId } },
  { repair: { vehicleId } },
];

export type PurgePreview =
  | { ok: true; label: string; counts: PurgeCounts }
  | { ok: false; error: PurgeRefusal; references?: string[] };

/** What purging this account would delete, or why it is refused. */
export async function previewUserPurge(userId: string): Promise<PurgePreview> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, isTestData: true, name: true, bookings: { select: { id: true } } },
  });
  const refusal = userPurgeRefusal(user);
  if (refusal || !user) return { ok: false, error: refusal ?? "unknown" };
  const ids = user.bookings.map((b) => b.id);
  return {
    ok: true,
    label: user.name,
    counts: await countsFor(prisma, ids, { scans: [{ userId }] }),
  };
}

export async function previewVehiclePurge(vehicleId: string): Promise<PurgePreview> {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: { isTestData: true, plate: true, bookings: { select: { id: true } } },
  });
  const real = vehicle ? await realBookingsOf(prisma, vehicleId) : [];
  const refusal = vehiclePurgeRefusal(vehicle, real.length);
  if (refusal || !vehicle)
    return { ok: false, error: refusal ?? "unknown", references: real.map((b) => b.reference) };
  const ids = vehicle.bookings.map((b) => b.id);
  return {
    ok: true,
    label: vehicle.plate,
    counts: await countsFor(prisma, ids, {
      photos: vehiclePhotos(vehicleId),
      scans: [{ vehicleId }],
    }),
  };
}

/** What purging this booking alone would delete, or why it is refused. */
export async function previewBookingPurge(bookingId: string): Promise<PurgePreview> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { isTestData: true, reference: true },
  });
  const refusal = bookingPurgeRefusal(booking);
  if (refusal || !booking) return { ok: false, error: refusal ?? "unknown" };
  return { ok: true, label: booking.reference, counts: await countsFor(prisma, [bookingId]) };
}

/**
 * Deletes these bookings and every row hanging from them, in foreign-key order. Returns the
 * storage keys of their photos and scans, to delete once the transaction has committed.
 */
async function deleteBookings(
  tx: Tx,
  bookingIds: string[],
  { keepDamages }: { keepDamages: boolean },
): Promise<string[]> {
  if (bookingIds.length === 0) return [];
  const inBookings = { bookingId: { in: bookingIds } };
  const inspections = await tx.inspection.findMany({
    where: inBookings,
    select: { id: true },
  });
  const inspectionIds = inspections.map((i) => i.id);
  const [photos, scans] = await Promise.all([
    tx.photo.findMany({
      where: {
        OR: [
          { inspectionId: { in: inspectionIds } },
          ...(keepDamages ? [] : [{ damage: { inspectionId: { in: inspectionIds } } }]),
        ],
      },
      select: { storageKey: true },
    }),
    tx.scannedDocument.findMany({ where: inBookings, select: { storageKey: true } }),
  ]);
  // Invoices: credit notes first (they point to the invoice they cancel), then the rest.
  await tx.invoice.deleteMany({ where: { ...inBookings, creditedInvoiceId: { not: null } } });
  await tx.invoice.deleteMany({ where: inBookings });
  await tx.payment.deleteMany({ where: inBookings });
  await tx.bookingCharge.deleteMany({ where: inBookings });
  await tx.bookingIncident.deleteMany({ where: inBookings });
  await tx.bookingExtension.deleteMany({ where: inBookings });
  await tx.emailLog.deleteMany({ where: inBookings });
  // Contract: its amendments and signatures cascade.
  await tx.rentalContract.deleteMany({ where: inBookings });
  await tx.scannedDocument.deleteMany({ where: inBookings });
  // Damages found at these inspections. On a real car they stay on its file (only the link to
  // the purged inspection goes): a test customer's rental must not erase a real dent. On a test
  // car they go (their photos cascade).
  if (keepDamages)
    await tx.damage.updateMany({
      where: { inspectionId: { in: inspectionIds } },
      data: { inspectionId: null },
    });
  else await tx.damage.deleteMany({ where: { inspectionId: { in: inspectionIds } } });
  await tx.inspection.deleteMany({ where: inBookings });
  // Ratings, options, discount and cancellation requests cascade with the booking.
  await tx.booking.deleteMany({ where: { id: { in: bookingIds } } });
  return [...photos, ...scans].map((f) => f.storageKey);
}

/** A purge touches many rows: more than Prisma's default 5 s. */
const PURGE_TX = { timeout: 60_000, maxWait: 10_000 };

export type PurgeResult =
  { ok: true; counts: PurgeCounts } | { ok: false; error: PurgeRefusal; references?: string[] };

/** A test customer and everything linked: bookings, documents, sign-in methods, scans. */
export async function purgeTestUser(actor: AuditActor, userId: string): Promise<PurgeResult> {
  const keys: string[] = [];
  const result = await prisma.$transaction(async (tx): Promise<PurgeResult> => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, isTestData: true, email: true, bookings: { select: { id: true } } },
    });
    const refusal = userPurgeRefusal(user);
    if (refusal || !user) return { ok: false, error: refusal ?? "unknown" };
    const ids = user.bookings.map((b) => b.id);
    const counts = await countsFor(tx, ids, { scans: [{ userId }] });
    keys.push(...(await deleteBookings(tx, ids, { keepDamages: true })));
    const scans = await tx.scannedDocument.findMany({
      where: { userId },
      select: { storageKey: true },
    });
    keys.push(...scans.map((s) => s.storageKey));
    await tx.scannedDocument.deleteMany({ where: { userId } });
    // Email log (D60): what was sent to this test customer goes with them.
    await tx.emailLog.deleteMany({
      where: { OR: [{ userId }, { recipient: user.email.trim().toLowerCase() }] },
    });
    // Email links (verification, password reset) have no foreign key: keyed by address or user id.
    await tx.verification.deleteMany({
      where: { OR: [{ identifier: user.email }, { value: userId }] },
    });
    // Sessions, sign-in accounts, passkeys, second factor, push subscriptions, calendar
    // requests and discounts reserved to this customer cascade with the row.
    await tx.user.delete({ where: { id: userId } });
    // Written in the same transaction, without the person's name: the audit line outlives them.
    await logAudit(
      actor,
      { action: "testData.purge", targetType: "user", targetId: userId, details: counts },
      tx,
    );
    return { ok: true, counts };
  }, PURGE_TX);
  if (result.ok) await deleteObjects(keys);
  return result;
}

/** A test car and everything linked. Refused while real customers have bookings on it. */
export async function purgeTestVehicle(actor: AuditActor, vehicleId: string): Promise<PurgeResult> {
  const keys: string[] = [];
  let imageUrl: string | null = null;
  const result = await prisma.$transaction(async (tx): Promise<PurgeResult> => {
    // Same lock as createBooking: no booking can slip in while the car is being purged.
    await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const vehicle = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: { isTestData: true, plate: true, imageUrl: true, bookings: { select: { id: true } } },
    });
    const real = vehicle ? await realBookingsOf(tx, vehicleId) : [];
    const refusal = vehiclePurgeRefusal(vehicle, real.length);
    if (refusal || !vehicle)
      return { ok: false, error: refusal ?? "unknown", references: real.map((b) => b.reference) };
    imageUrl = vehicle.imageUrl;
    const ids = vehicle.bookings.map((b) => b.id);
    const counts = await countsFor(tx, ids, {
      photos: vehiclePhotos(vehicleId),
      scans: [{ vehicleId }],
    });
    keys.push(...(await deleteBookings(tx, ids, { keepDamages: false })));
    const [photos, scans] = await Promise.all([
      tx.photo.findMany({ where: { OR: vehiclePhotos(vehicleId) }, select: { storageKey: true } }),
      tx.scannedDocument.findMany({ where: { vehicleId }, select: { storageKey: true } }),
    ]);
    keys.push(...[...photos, ...scans].map((f) => f.storageKey));
    await tx.scannedDocument.deleteMany({ where: { vehicleId } });
    // Damages before repairs (a damage points to its repair); their photos cascade.
    await tx.damage.deleteMany({ where: { vehicleId } });
    await tx.repair.deleteMany({ where: { vehicleId } });
    await tx.vehicleAppointment.deleteMany({ where: { vehicleId } });
    await tx.rating.deleteMany({ where: { vehicleId } });
    // Discounts limited to this car (bookings keep the amounts they got: discountId set null).
    await tx.discount.deleteMany({ where: { vehicleId } });
    // Its own options and the catalogue options switched on for it cascade with the row.
    await tx.vehicle.delete({ where: { id: vehicleId } });
    await logAudit(
      actor,
      {
        action: "testData.purge",
        targetType: "vehicle",
        targetId: vehicleId,
        details: { ...counts, plate: vehicle.plate },
      },
      tx,
    );
    return { ok: true, counts };
  }, PURGE_TX);
  if (result.ok) {
    await deleteObjects(keys);
    await deleteVehiclePhoto(imageUrl);
  }
  return result;
}

/**
 * A test booking alone: its contract, invoices, payments, inspections and scans. The customer
 * and the car stay, and so do the damages found at its inspections (on the car's file, as for a
 * test customer: a test rental must not erase a real dent).
 */
export async function purgeTestBooking(actor: AuditActor, bookingId: string): Promise<PurgeResult> {
  const keys: string[] = [];
  const result = await prisma.$transaction(async (tx): Promise<PurgeResult> => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { isTestData: true, reference: true },
    });
    const refusal = bookingPurgeRefusal(booking);
    if (refusal || !booking) return { ok: false, error: refusal ?? "unknown" };
    const counts = await countsFor(tx, [bookingId]);
    keys.push(...(await deleteBookings(tx, [bookingId], { keepDamages: true })));
    await logAudit(
      actor,
      {
        action: "testData.purge",
        targetType: "booking",
        targetId: bookingId,
        details: { ...counts, reference: booking.reference },
      },
      tx,
    );
    return { ok: true, counts };
  }, PURGE_TX);
  if (result.ok) await deleteObjects(keys);
  return result;
}

/**
 * Deletes a real booking for good (D64), with its invoices, payments, contract and condition
 * reports, as a test booking is purged: damages found stay on the car's file. The caller has
 * checked the DELETE_BOOKINGS grant. Logged with the reference and what went.
 */
export async function deleteBookingForGood(
  actor: AuditActor,
  bookingId: string,
): Promise<
  { ok: true; reference: string } | { ok: false; error: "invalidForm" | "alreadyPickedUp" }
> {
  const keys: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { reference: true, inspections: { select: { kind: true } } },
    });
    if (!booking) return { ok: false as const, error: "invalidForm" as const };
    // The car is out: received first, or nothing would show it is (operationalVehicle).
    const kinds = booking.inspections.map((i) => i.kind);
    if (kinds.includes("PICKUP") && !kinds.includes("RETURN")) {
      return { ok: false as const, error: "alreadyPickedUp" as const };
    }
    const counts = await countsFor(tx, [bookingId]);
    keys.push(...(await deleteBookings(tx, [bookingId], { keepDamages: true })));
    await logAudit(
      actor,
      {
        action: "booking.delete",
        targetType: "booking",
        targetId: bookingId,
        details: { ...counts, reference: booking.reference },
      },
      tx,
    );
    return { ok: true as const, reference: booking.reference };
  }, PURGE_TX);
  if (result.ok) await deleteObjects(keys);
  return result;
}
