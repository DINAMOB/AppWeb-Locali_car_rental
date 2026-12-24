import "server-only";
import { endedBefore } from "@/lib/open-end";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  RETENTION_BATCH_SIZE as BATCH,
  retentionCutoffs,
  type RetentionCutoffs,
} from "@/lib/retention";
import {
  deleteObjectsOrThrow,
  getObject,
  isStorageConfigured,
  StorageUnavailableError,
} from "./storage";
import { deleteUserAccount } from "./users";

// Scheduled purge of personal data past its retention period (docs/legal.md section 4,
// durations in src/lib/retention.ts). Called by POST /api/cron/purge and `npm run purge`.
// Every rule is idempotent (a second run finds nothing) and works in batches. Only counts
// are logged, never personal data.

export type RetentionReport = {
  dryRun: boolean;
  sessions: number;
  verifications: number;
  auditLogs: number;
  emailLogs: number;
  inactiveAccounts: number;
  licenseUsers: number;
  licenseBookings: number;
  conditionReports: {
    inspections: number;
    damages: number;
    /** Open damage (not repaired yet) kept on the vehicle, unlinked from the old rental. */
    damagesDetached: number;
    photos: number;
    /** Reports left in place because their photos could not be deleted from storage. */
    skippedNoStorage: number;
  };
  contracts: number;
  invoices: number;
  /** Scanned documents past their rule (licence: days; contract and invoices: as above). */
  scans: number;
  /** Scans left in place because storage could not be reached. */
  scansSkippedNoStorage: number;
  archivedAccounts: number;
};

/** Ids of the next batch, or of all matching rows in a dry run (to count them). */
type Ids = { id: string }[];

const ids = (rows: Ids) => rows.map((r) => r.id);

/** Runs `step` on batches until a batch comes back short. Returns the total processed. */
async function inBatches(step: () => Promise<number>): Promise<number> {
  let total = 0;
  for (;;) {
    const n = await step();
    total += n;
    if (n < BATCH) return total;
  }
}

// --- Sign-in data -------------------------------------------------------------------------

/**
 * Expired sessions. The last session activity is first copied to User.updatedAt (unless
 * already later): it is the sign-in date the inactive-account rule relies on once the
 * session row is gone.
 */
async function purgeExpiredSessions(c: RetentionCutoffs, dryRun: boolean) {
  const where = { expiresAt: { lt: c.expired } };
  if (dryRun) return prisma.session.count({ where });
  return inBatches(async () => {
    const batch = ids(await prisma.session.findMany({ where, select: { id: true }, take: BATCH }));
    if (batch.length === 0) return 0;
    await prisma.$transaction([
      // Raw SQL: Prisma's @updatedAt would stamp "now" instead of the session date.
      prisma.$executeRaw`
        UPDATE "User" u SET "updatedAt" = s.last
        FROM (SELECT "userId", max("updatedAt") AS last FROM "Session"
              WHERE id = ANY(${batch}::uuid[]) GROUP BY "userId") s
        WHERE u.id = s."userId" AND u."updatedAt" < s.last`,
      prisma.session.deleteMany({ where: { id: { in: batch } } }),
    ]);
    return batch.length;
  });
}

/** Expired email verification and password reset tokens. */
async function purgeExpiredVerifications(c: RetentionCutoffs, dryRun: boolean) {
  const where = { expiresAt: { lt: c.expired } };
  if (dryRun) return prisma.verification.count({ where });
  return inBatches(async () => {
    const batch = ids(
      await prisma.verification.findMany({ where, select: { id: true }, take: BATCH }),
    );
    if (batch.length > 0) await prisma.verification.deleteMany({ where: { id: { in: batch } } });
    return batch.length;
  });
}

/** Staff action log older than RETENTION.auditLogYears. */
async function purgeAuditLogs(c: RetentionCutoffs, dryRun: boolean) {
  const where = { createdAt: { lt: c.auditLog } };
  if (dryRun) return prisma.auditLog.count({ where });
  return inBatches(async () => {
    const batch = ids(await prisma.auditLog.findMany({ where, select: { id: true }, take: BATCH }));
    if (batch.length > 0) await prisma.auditLog.deleteMany({ where: { id: { in: batch } } });
    return batch.length;
  });
}

/** Log of the emails sent (D60), older than RETENTION.emailLogYears. */
async function purgeEmailLogs(c: RetentionCutoffs, dryRun: boolean) {
  const where = { createdAt: { lt: c.emailLog } };
  if (dryRun) return prisma.emailLog.count({ where });
  return inBatches(async () => {
    const batch = ids(await prisma.emailLog.findMany({ where, select: { id: true }, take: BATCH }));
    if (batch.length > 0) await prisma.emailLog.deleteMany({ where: { id: { in: batch } } });
    return batch.length;
  });
}

// --- Customer accounts --------------------------------------------------------------------

/**
 * Customer accounts without sign-in or booking for RETENTION.inactiveAccountYears: deleted
 * like a customer's own request (deleteUserAccount: removed if no booking, else archived
 * and purged by the rules below). Admin accounts are never touched.
 */
async function purgeInactiveAccounts(c: RetentionCutoffs, now: Date, dryRun: boolean) {
  const since = c.inactiveAccount;
  const where: Prisma.UserWhereInput = {
    role: "CLIENT",
    deletedAt: null,
    // Profile edits and, once its session is purged, the last sign-in (purgeExpiredSessions).
    updatedAt: { lt: since },
    sessions: { none: { updatedAt: { gte: since } } },
    bookings: {
      none: {
        OR: [
          { createdAt: { gte: since } },
          { endAt: { gte: since } },
          // A courtesy car lent without an end (SAV) and not back yet.
          { endAt: null, status: { in: ["PENDING", "CONFIRMED"] } },
        ],
      },
    },
  };
  if (dryRun) return prisma.user.count({ where });
  let done = 0;
  let cursor: string | undefined;
  for (;;) {
    // Cursor: a refused deletion (should not happen with this filter) stays behind it.
    const batch = ids(
      await prisma.user.findMany({
        where: { ...where, ...(cursor && { id: { gt: cursor } }) },
        select: { id: true },
        orderBy: { id: "asc" },
        take: BATCH,
      }),
    );
    for (const id of batch)
      if ((await deleteUserAccount(id, now, { evenUnsettled: true })).ok) done++;
    if (batch.length < BATCH) return done;
    cursor = batch[batch.length - 1];
  }
}

const RENTED = ["CONFIRMED", "COMPLETED"] as const;

/**
 * Licence data, RETENTION.licenseAfterRentalYears after the end of the customer's last
 * rental, when nothing is booked ahead. Customers who never rented keep it while their
 * account is active (they may book); the inactive-account rule covers them.
 *
 * The rental contract (RentalContract.content) also holds the driver's licence number, and
 * is kept 10 years as a whole (contract retention rule). It is not edited here: whether the
 * licence number may stay in the contract that long, or must be blanked after 1 year like
 * everywhere else, is an open question for the lawyer (docs/legal.md section 4).
 */
async function purgeLicenseData(c: RetentionCutoffs, dryRun: boolean) {
  const userWhere: Prisma.UserWhereInput = {
    OR: [
      { licenseNumber: { not: null } },
      { idDocumentNumber: { not: null } },
      { licenseIssuedOn: { not: null } },
      { licenseExpiresOn: { not: null } },
      { licenseVerifiedAt: { not: null } },
      { licenseVerifiedByName: { not: null } },
    ],
    AND: [
      { bookings: { some: { status: { in: [...RENTED] } } } },
      { bookings: { none: { status: { in: [...RENTED] }, endAt: { gte: c.license } } } },
      // Nothing open, whatever its dates (a car not returned on time is still a running rental).
      { bookings: { none: { status: { in: ["PENDING", "CONFIRMED"] } } } },
    ],
  };
  const bookingWhere: Prisma.BookingWhereInput = {
    AND: [endedBefore(c.license)],
    status: { in: ["CANCELLED", "COMPLETED"] }, // never the driver of a rental still open
    OR: [
      { driverLicenseNumber: { not: null } },
      { driverIdNumber: { not: null } },
      { driverBirthDate: { not: null } },
    ],
  };
  if (dryRun) {
    const [users, bookings] = await Promise.all([
      prisma.user.count({ where: userWhere }),
      prisma.booking.count({ where: bookingWhere }),
    ]);
    return { users, bookings };
  }
  const users = await inBatches(async () => {
    const batch = ids(
      await prisma.user.findMany({ where: userWhere, select: { id: true }, take: BATCH }),
    );
    if (batch.length === 0) return 0;
    // Raw SQL: keeps User.updatedAt, the activity date of the inactive-account rule.
    await prisma.$executeRaw`
      UPDATE "User" SET "licenseNumber" = NULL, "idDocumentNumber" = NULL, "licenseIssuedOn" = NULL,
        "licenseExpiresOn" = NULL, "licenseVerifiedAt" = NULL, "licenseVerifiedById" = NULL,
        "licenseVerifiedByName" = NULL
      WHERE id = ANY(${batch}::uuid[])`;
    return batch.length;
  });
  const bookings = await inBatches(async () => {
    const batch = ids(
      await prisma.booking.findMany({ where: bookingWhere, select: { id: true }, take: BATCH }),
    );
    if (batch.length > 0) {
      await prisma.booking.updateMany({
        where: { id: { in: batch } },
        data: { driverLicenseNumber: null, driverIdNumber: null, driverBirthDate: null },
      });
    }
    return batch.length;
  });
  return { users, bookings };
}

// --- Rental file ------------------------------------------------------------------------

/** True if the bucket answers. A missing key is a normal answer; a failure is not. */
async function storageReachable(): Promise<boolean> {
  if (!isStorageConfigured()) return false;
  try {
    const probe = await getObject(`retention-probe/${randomUUID()}`);
    await probe?.body.cancel();
    return true;
  } catch (e) {
    if (e instanceof StorageUnavailableError) return false;
    throw e;
  }
}

/** S3 DeleteObjects accepts at most 1000 keys per call. Throws on any failure: rows stay. */
async function deleteStoredPhotos(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) await deleteObjectsOrThrow(keys.slice(i, i + 1000));
}

/**
 * Condition reports RETENTION.conditionReportYears after the end of the rental: the
 * inspection, damage found there and all their photos (objects first, then rows). Damage
 * not repaired yet is still a fact about the car: it stays on the vehicle, unlinked from the
 * rental. Without reachable storage, reports with photos are left for a later run.
 */
async function purgeConditionReports(c: RetentionCutoffs, dryRun: boolean) {
  const old: Prisma.InspectionWhereInput = { booking: { endAt: { lt: c.conditionReports } } };
  const withoutPhotos: Prisma.InspectionWhereInput = {
    photos: { none: {} },
    damages: { none: { photos: { some: {} } } },
  };
  const storage = await storageReachable();
  const result = { inspections: 0, damages: 0, damagesDetached: 0, photos: 0, skippedNoStorage: 0 };
  if (!storage)
    result.skippedNoStorage = await prisma.inspection.count({
      where: { ...old, NOT: withoutPhotos },
    });
  const where = storage ? old : { ...old, ...withoutPhotos };

  if (dryRun) {
    const [inspections, damages, damagesDetached, photos] = await Promise.all([
      prisma.inspection.count({ where }),
      prisma.damage.count({ where: { inspection: where, repairId: { not: null } } }),
      prisma.damage.count({ where: { inspection: where, repairId: null } }),
      prisma.photo.count({
        where: {
          OR: [{ inspection: where }, { damage: { inspection: where, repairId: { not: null } } }],
        },
      }),
    ]);
    return { ...result, inspections, damages, damagesDetached, photos };
  }

  result.inspections = await inBatches(async () => {
    const batch = await prisma.inspection.findMany({
      where,
      select: {
        id: true,
        photos: { select: { storageKey: true } },
        damages: { select: { id: true, repairId: true, photos: { select: { storageKey: true } } } },
      },
      take: BATCH,
    });
    if (batch.length === 0) return 0;
    const damages = batch.flatMap((i) => i.damages);
    const repaired = damages.filter((d) => d.repairId !== null);
    const open = damages.filter((d) => d.repairId === null);
    const keys = [...batch.flatMap((i) => i.photos), ...repaired.flatMap((d) => d.photos)].map(
      (p) => p.storageKey,
    );

    await deleteStoredPhotos(keys);
    const inspectionIds = ids(batch);
    const repairedIds = ids(repaired);
    await prisma.$transaction([
      prisma.photo.deleteMany({
        where: { OR: [{ inspectionId: { in: inspectionIds } }, { damageId: { in: repairedIds } }] },
      }),
      prisma.damage.deleteMany({ where: { id: { in: repairedIds } } }),
      prisma.damage.updateMany({ where: { id: { in: ids(open) } }, data: { inspectionId: null } }),
      prisma.inspection.deleteMany({ where: { id: { in: inspectionIds } } }),
    ]);
    result.damages += repaired.length;
    result.damagesDetached += open.length;
    result.photos += keys.length;
    return batch.length;
  });
  return result;
}

/** Rental contracts RETENTION.contractYears after the end of the rental. */
async function purgeContracts(c: RetentionCutoffs, dryRun: boolean) {
  const where = { booking: endedBefore(c.contracts) };
  if (dryRun) return prisma.rentalContract.count({ where });
  return inBatches(async () => {
    const batch = ids(
      await prisma.rentalContract.findMany({ where, select: { id: true }, take: BATCH }),
    );
    if (batch.length > 0) await prisma.rentalContract.deleteMany({ where: { id: { in: batch } } });
    return batch.length;
  });
}

/**
 * Invoices and credit notes past their accounting retention. Credit notes go first: an
 * invoice is deleted only once the credit note pointing at it is gone (always issued later,
 * so it reaches its cutoff later or in the same run).
 */
async function purgeInvoices(c: RetentionCutoffs, dryRun: boolean) {
  const old = { issuedAt: { lt: c.invoices } };
  if (dryRun) return prisma.invoice.count({ where: old });
  let total = 0;
  for (const where of [
    { ...old, kind: "CREDIT_NOTE" as const },
    { ...old, kind: "INVOICE" as const, creditNote: { is: null } },
  ]) {
    total += await inBatches(async () => {
      const batch = ids(
        await prisma.invoice.findMany({ where, select: { id: true }, take: BATCH }),
      );
      if (batch.length > 0) await prisma.invoice.deleteMany({ where: { id: { in: batch } } });
      return batch.length;
    });
  }
  return total;
}

/**
 * Scans: only vehicle papers (D35) and partner order forms (D40) are made now. Older kinds
 * (licence, contract, customer invoice) all go; supplier invoices with the invoices (counted from
 * the scan date); an order form as long as the partner's invoice it backs (D40), and never
 * before its own date; vehicle
 * documents stay with their vehicle. Files first, then rows; without reachable storage
 * everything waits for a later run.
 */
async function purgeScans(c: RetentionCutoffs, dryRun: boolean) {
  const where = {
    OR: [
      {
        kind: { in: ["LICENSE" as const, "SIGNED_CONTRACT" as const, "CUSTOMER_INVOICE" as const] },
      },
      { kind: "SUPPLIER_INVOICE" as const, createdAt: { lt: c.invoices } },
      {
        kind: "SERVICE_ORDER" as const,
        createdAt: { lt: c.invoices },
        booking: { invoices: { none: { issuedAt: { gte: c.invoices } } } },
      },
      // Licence and identity photos (D41): like the licence data, a year after the rental.
      {
        kind: { in: ["DRIVER_LICENSE" as const, "IDENTITY_DOCUMENT" as const] },
        booking: endedBefore(c.license),
      },
    ],
  };
  if (dryRun) return { scans: await prisma.scannedDocument.count({ where }), skipped: 0 };
  const pending = await prisma.scannedDocument.count({ where });
  if (pending === 0) return { scans: 0, skipped: 0 };
  if (!(await storageReachable())) return { scans: 0, skipped: pending };
  const scans = await inBatches(async () => {
    const batch = await prisma.scannedDocument.findMany({
      where,
      select: { id: true, storageKey: true },
      take: BATCH,
    });
    if (batch.length === 0) return 0;
    await deleteStoredPhotos(batch.map((s) => s.storageKey));
    await prisma.scannedDocument.deleteMany({ where: { id: { in: ids(batch) } } });
    return batch.length;
  });
  return { scans, skipped: 0 };
}

/** Name of an archived account once nothing requires it any more. */
export const ERASED_NAME = "";

/**
 * Archived (deleted) accounts kept for their contracts and invoices: once none is left and
 * the last rental ended more than RETENTION.contractYears ago, the remaining identity data
 * is erased, on the account and on its bookings. The rows stay (anonymous) for the fleet
 * history and vehicle ratings.
 */
async function eraseArchivedAccounts(c: RetentionCutoffs, dryRun: boolean) {
  const where: Prisma.UserWhereInput = {
    deletedAt: { not: null },
    name: { not: ERASED_NAME },
    bookings: {
      none: {
        OR: [
          { endAt: { gte: c.contracts } },
          {
            endAt: null,
            OR: [{ status: { not: "CANCELLED" } }, { startAt: { gte: c.contracts } }],
          },
          { invoices: { some: {} } },
          { contract: { isNot: null } },
        ],
      },
    },
  };
  if (dryRun) return prisma.user.count({ where });
  return inBatches(async () => {
    const batch = ids(await prisma.user.findMany({ where, select: { id: true }, take: BATCH }));
    if (batch.length === 0) return 0;
    await prisma.$transaction([
      prisma.booking.updateMany({
        where: { userId: { in: batch } },
        // Every free or identifying text of the booking; the order number stays (a partner's
        // reference, required on a confirmed courtesy booking: Booking_partner_has_order_number).
        data: {
          driverName: null,
          driverAddress: null,
          driverBirthDate: null,
          driverLicenseNumber: null,
          driverIdNumber: null,
          cancelNote: null,
          customerNote: null,
          flightNumber: null,
          partnerVehiclePlate: null,
          partnerRepairOrder: null,
          dailyRateNote: null,
        },
      }),
      prisma.bookingIncident.updateMany({
        where: { booking: { userId: { in: batch } } },
        data: { place: null, description: "", thirdParty: null, policeReport: null },
      }),
      // A closed incident keeps a note (BookingIncident_closed_has_note): emptied, not null.
      prisma.bookingIncident.updateMany({
        where: { booking: { userId: { in: batch } }, closingNote: { not: null } },
        data: { closingNote: "" },
      }),
      prisma.bookingCharge.updateMany({
        where: { booking: { userId: { in: batch } } },
        data: { note: null },
      }),
      prisma.cancellationRequest.updateMany({
        where: { booking: { userId: { in: batch } } },
        data: { message: null },
      }),
      prisma.user.updateMany({
        where: { id: { in: batch } },
        data: {
          name: ERASED_NAME,
          birthDate: null,
          addressLine: null,
          postalCode: null,
          city: null,
          country: null,
          licenseNumber: null,
          idDocumentNumber: null,
          licenseIssuedOn: null,
          licenseExpiresOn: null,
          licenseVerifiedAt: null,
          licenseVerifiedById: null,
          licenseVerifiedByName: null,
        },
      }),
    ]);
    return batch.length;
  });
}

/**
 * Applies every retention rule at `now`. With `dryRun`, nothing changes and the counts are
 * what a real run would handle (rules that feed each other, like inactive accounts then
 * licence data, may show less than the real run).
 */
export async function runRetention(
  now: Date,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<RetentionReport> {
  const c = retentionCutoffs(now);
  const sessions = await purgeExpiredSessions(c, dryRun);
  const verifications = await purgeExpiredVerifications(c, dryRun);
  const auditLogs = await purgeAuditLogs(c, dryRun);
  const emailLogs = await purgeEmailLogs(c, dryRun);
  const inactiveAccounts = await purgeInactiveAccounts(c, now, dryRun);
  const license = await purgeLicenseData(c, dryRun);
  const conditionReports = await purgeConditionReports(c, dryRun);
  const contracts = await purgeContracts(c, dryRun);
  const invoices = await purgeInvoices(c, dryRun);
  const scans = await purgeScans(c, dryRun);
  const archivedAccounts = await eraseArchivedAccounts(c, dryRun);

  const report: RetentionReport = {
    dryRun,
    sessions,
    verifications,
    auditLogs,
    emailLogs,
    inactiveAccounts,
    licenseUsers: license.users,
    licenseBookings: license.bookings,
    conditionReports,
    contracts,
    invoices,
    scans: scans.scans,
    scansSkippedNoStorage: scans.skipped,
    archivedAccounts,
  };
  console.info("[retention]", JSON.stringify(report));
  return report;
}
