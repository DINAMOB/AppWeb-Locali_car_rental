import { isDepositSecured } from "@/lib/deposit";
import "server-only";
import { inspectionCovers } from "@/lib/maintenance";
import { holdsAfter } from "@/lib/open-end";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  agencyToday,
  checkInspectable,
  checkReturnMileage,
  licenseVerifiedFor,
  type DamageInput,
  type FleetCareError,
  type InspectionInput,
  type InspectionKind,
  type RepairInput,
} from "@/lib/fleet-care";
import { earlyReturnEnd, repriceBooking } from "@/lib/booking-change";
import { issueInvoice, reissueInvoice } from "./invoices";
import { EXTENSIONS, MAX_INSPECTION_PHOTOS, validateUpload } from "@/lib/uploads";
import { deleteObjects, putObject, StorageUnavailableError } from "./storage";
import { logAudit, type AuditActor } from "./audit";
import { setVehicleHold } from "./vehicles";
import { lockVehicle, outNow } from "./appointments";
import {
  inspectionDetails,
  photoIds,
  signNewReport,
  type SignatureContext,
} from "./inspection-signatures";
import type { VehicleHold } from "@/lib/vehicle-state";

// Vehicle file: condition reports at handover and return, damage, repairs, their photos.
// Writers are admins (callers pass the id from requireAdmin()); customers only read the
// reports of their own bookings (getCustomerBookingFile, canViewPhoto).

type Result = { ok: true } | { ok: false; error: FleetCareError };
type StoredPhoto = { storageKey: string; contentType: string; sizeBytes: number };

/**
 * Checks the files (real type read from their bytes, size, count) and uploads them.
 * Nothing is uploaded unless every file is valid. The empty part a file input sends when
 * nothing was picked is ignored.
 */
async function uploadPhotos(
  files: File[],
): Promise<{ ok: true; photos: StoredPhoto[] } | { ok: false; error: FleetCareError }> {
  const picked = files.filter((f) => f.size > 0);
  if (picked.length > MAX_INSPECTION_PHOTOS) return { ok: false, error: "tooManyPhotos" };

  const checked: (StoredPhoto & { bytes: Uint8Array })[] = [];
  for (const file of picked) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = validateUpload(bytes.subarray(0, 16), bytes.length);
    if (!check.ok || check.type === "application/pdf") return { ok: false, error: "invalidPhoto" };
    const month = new Date().toISOString().slice(0, 7);
    checked.push({
      storageKey: `photos/${month}/${randomUUID()}.${EXTENSIONS[check.type]}`,
      contentType: check.type,
      sizeBytes: bytes.length,
      bytes,
    });
  }

  const done: string[] = [];
  try {
    for (const p of checked) {
      await putObject(p.storageKey, p.bytes, p.contentType);
      done.push(p.storageKey);
    }
  } catch (e) {
    await deleteObjects(done);
    if (e instanceof StorageUnavailableError) return { ok: false, error: "storageUnavailable" };
    throw e;
  }
  return {
    ok: true,
    photos: checked.map((p) => ({
      storageKey: p.storageKey,
      contentType: p.contentType,
      sizeBytes: p.sizeBytes,
    })),
  };
}

/** Uploads, then runs `save`; if saving fails, the uploaded objects are removed. */
async function withPhotos(
  files: File[],
  save: (photos: StoredPhoto[]) => Promise<Result>,
): Promise<Result> {
  const upload = await uploadPhotos(files);
  if (!upload.ok) return upload;
  const keys = upload.photos.map((p) => p.storageKey);
  try {
    const result = await save(upload.photos);
    if (!result.ok) await deleteObjects(keys);
    return result;
  } catch (e) {
    await deleteObjects(keys);
    throw e;
  }
}

/**
 * What keeps a car from going out besides its state (D53, the rules of operationalVehicle): open
 * major damage, another rental of it picked up and never brought back.
 */
const vehicleBlockers = (bookingId: string) => ({
  _count: { select: { damages: { where: { repairId: null, severity: "MAJOR" as const } } } },
  bookings: {
    where: {
      id: { not: bookingId },
      ...outNow,
    },
    select: { id: true, reference: true },
    take: 1,
  },
});

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * Records the handover or return report of a booking. The return report also closes the
 * booking (COMPLETED): the car is back, its slot is free again for the remaining days.
 */
export async function recordInspection(
  actor: AuditActor,
  bookingId: string,
  kind: InspectionKind,
  input: InspectionInput,
  files: File[],
  /** Whether the actor may set the car's state (FLEET): otherwise the state it has stays. */
  {
    setHold = true,
    damages = [],
    signature,
  }: {
    setHold?: boolean;
    /** New damage noted on the plan during the report, saved with it or not at all. */
    damages?: DamageInput[];
    /** Drawn by the customer on the device of the actor, who is the witness (D68). */
    signature?: { drawing: string; context: SignatureContext };
  } = {},
): Promise<Result & { partnerInvoiced?: boolean }> {
  const adminId = actor.id;
  let partnerInvoiced = false;
  const load = (tx: Prisma.TransactionClient = prisma) =>
    tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        startAt: true,
        endAt: true,
        depositStatus: true,
        billedToPartner: true,
        driverLicenseNumber: true,
        driverBirthDate: true,
        invoices: {
          where: { kind: "INVOICE", extensionId: null, voidedAt: null },
          select: { content: true },
        },
        extensions: {
          where: { status: "APPROVED", billedSeparately: true, invoice: { is: null } },
          select: { id: true },
        },
        user: { select: { licenseVerifiedAt: true, licenseNumber: true, birthDate: true } },
        vehicle: {
          select: {
            id: true,
            inService: true,
            holdReason: true,
            technicalInspectionDueOn: true,
            ...vehicleBlockers(bookingId),
          },
        },
        inspections: { select: { kind: true, mileageKm: true } },
      },
    });

  // Checked before uploading (no orphan photos for a refused report), then again inside the
  // transaction against a concurrent save.
  const check = async (
    booking: Awaited<ReturnType<typeof load>>,
    db: Prisma.TransactionClient = prisma,
  ): Promise<
    Result & { vehicleId?: string; vehicleHold?: VehicleHold | null; pickupKm?: number }
  > => {
    if (!booking) return { ok: false, error: "notInspectable" };
    const licenseVerified = licenseVerifiedFor(booking);
    const error = checkInspectable(
      {
        ...booking,
        licenseVerified,
        depositSecured: isDepositSecured(booking.depositStatus),
        // A courtesy car is paid by the partner, invoiced at the reception (D40).
        // An invoice corrected upwards says nothing about payment until the balance is taken.
        paid:
          booking.billedToPartner ||
          booking.invoices.some((i) => (i.content as { payment?: unknown }).payment !== null),
        extensionsPaid: booking.extensions.length === 0,
        vehicleInService: booking.vehicle.inService,
        majorDamage: booking.vehicle._count.damages > 0,
        vehicleOut: booking.vehicle.bookings.length > 0,
        inspectionValid: inspectionCovers(
          booking.vehicle.technicalInspectionDueOn,
          // Open end (SAV): the inspection must cover the day the car leaves at least.
          agencyToday(booking.endAt ?? booking.startAt),
        ),
      },
      kind,
    );
    if (error) return { ok: false, error };
    // Keys handed over ahead of time: not while the car is promised to someone else before.
    const now = new Date();
    if (kind === "PICKUP" && now < booking.startAt) {
      const promised = await db.booking.count({
        where: {
          vehicleId: booking.vehicle.id,
          status: { in: ["PENDING", "CONFIRMED"] },
          startAt: { lt: booking.startAt },
          AND: [holdsAfter(now)],
        },
      });
      if (promised > 0) return { ok: false, error: "vehiclePromised" };
    }
    const pickup = booking.inspections.find((i) => i.kind === "PICKUP");
    if (kind === "RETURN" && pickup) {
      const mileageError = checkReturnMileage(
        pickup.mileageKm,
        input.mileageKm,
        input.pickupMileageWrong,
      );
      if (mileageError) return { ok: false, error: mileageError };
    }
    return {
      ok: true,
      vehicleId: booking.vehicle.id,
      vehicleHold: booking.vehicle.holdReason,
      pickupKm: pickup?.mileageKm ?? undefined,
    };
  };
  const first = await check(await load());
  if (!first.ok) return first;
  // A car just found badly damaged does not go out either (same rule as an open damage). What was
  // found is kept all the same, on the car, with the photos taken: from now on it holds the car in.
  const major = damages.find((d) => d.severity === "MAJOR");
  if (kind === "PICKUP" && major) {
    for (const found of [major, ...damages.filter((d) => d !== major)]) {
      const kept = await reportDamage(actor, first.vehicleId!, found, found === major ? files : []);
      if (!kept.ok) return kept;
    }
    return { ok: false, error: "vehicleDamaged" };
  }
  // A courtesy car's reception invoices the partner (D40): its details must be set first
  // (/admin/partner), said plainly instead of failing inside the transaction.
  if (
    kind === "RETURN" &&
    (await prisma.booking.count({ where: { id: bookingId, billedToPartner: true } })) === 1 &&
    !(await prisma.servicePartner.findUnique({ where: { id: 1 }, select: { id: true } }))
  ) {
    return { ok: false, error: "partnerMissing" };
  }

  try {
    return await withPhotos(files, (photos) =>
      prisma.$transaction(async (tx) => {
        // The booking first (same order as its other changes): a cancellation cannot slip in.
        await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
        // The car locked (as createBooking does) before reading its blockers again: two
        // handovers of one car, or a major damage reported meanwhile, cannot both pass.
        const locked = await tx.booking.findUnique({
          where: { id: bookingId },
          select: { vehicleId: true },
        });
        if (locked) await lockVehicle(tx, locked.vehicleId);
        const again = await check(await load(tx), tx);
        if (!again.ok) return again;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- not a column
        const { pickupMileageWrong, repriceEarly, afterReturn, ...report } = input;
        if (
          kind === "RETURN" &&
          pickupMileageWrong &&
          input.mileageKm !== null &&
          again.pickupKm! > input.mileageKm
        ) {
          // The handover reading stays as written, flagged: no longer the car's mileage.
          await tx.inspection.update({
            where: { bookingId_kind: { bookingId, kind: "PICKUP" } },
            data: { mileageWrong: true },
          });
        }
        const inspection = await tx.inspection.create({
          data: {
            bookingId,
            kind,
            ...report,
            createdById: adminId,
            photos: { create: photos.map((p) => ({ ...p, uploadedById: adminId })) },
          },
          select: { id: true },
        });
        for (const found of damages) {
          const damage = await tx.damage.create({
            data: {
              vehicleId: again.vehicleId!,
              ...found,
              inspectionId: inspection.id,
              reportedById: adminId,
            },
            select: { id: true },
          });
          await logAudit(
            actor,
            {
              action: "damage.report",
              targetType: "vehicle",
              targetId: again.vehicleId!,
              details: { damageId: damage.id, severity: found.severity },
            },
            tx,
          );
        }
        await logAudit(
          actor,
          {
            action: kind === "PICKUP" ? "inspection.pickup" : "inspection.return",
            targetType: "booking",
            targetId: bookingId,
            details: { mileageKm: input.mileageKm },
          },
          tx,
        );
        if (signature) {
          await signNewReport(tx, inspection.id, signature, actor.name, new Date());
          await logAudit(
            actor,
            { action: "inspection.signOnSite", targetType: "booking", targetId: bookingId },
            tx,
          );
        }
        if (kind === "RETURN") {
          const terms = await tx.booking.findUniqueOrThrow({
            where: { id: bookingId },
            select: {
              status: true,
              startAt: true,
              endAt: true,
              dailyRateCents: true,
              deliveryFeeCents: true,
              options: {
                select: { name: true, description: true, dailyRateCents: true, unit: true },
              },
              depositCents: true,
              discountPercent: true,
              billedToPartner: true,
              invoices: {
                where: { kind: "INVOICE", extensionId: null, voidedAt: null },
                select: { id: true },
              },
              _count: { select: { extensions: { where: { status: "APPROVED" } } } },
              inspections: { where: { kind: "PICKUP" }, select: { createdAt: true } },
            },
          });
          // Back before the planned end (D36): the rental ends now, the planned end is kept.
          // Repriced on the real days only when staff asks and nothing was extended (an
          // extension has its own invoice); the invoice is then corrected.
          const now = new Date();
          // Back before its order form (D40): it goes on waiting for it, confirmPartnerOrder then
          // closes and invoices it.
          const waitsForOrder = terms.status === "PENDING";
          const status = waitsForOrder ? ("PENDING" as const) : ("COMPLETED" as const);
          // A courtesy car lent without an end (SAV): the reception is its end, priced on the
          // real days at the partner rate before the invoice below.
          if (terms.endAt === null) {
            // Handed over before its planned start (car ready early): the loan began at the
            // handover, never ends before it starts (Booking_endAt_after_startAt).
            const pickedAt = terms.inspections[0]?.createdAt;
            const start = pickedAt && pickedAt < terms.startAt ? pickedAt : terms.startAt;
            const end = now > start ? now : new Date(start.getTime() + 60_000);
            const price = repriceBooking(terms, { start, end });
            await tx.booking.update({
              where: { id: bookingId },
              data: {
                status,
                ...(start !== terms.startAt && { startAt: start }),
                endAt: end,
                holdUntil: null, // the real end replaces the hold (Booking_hold_only_open_end)
                totalCents: price.totalCents,
                discountCents: price.discountCents,
              },
            });
          } else {
            const end = earlyReturnEnd({ startAt: terms.startAt, endAt: terms.endAt }, now);
            const price =
              end && input.repriceEarly && terms._count.extensions === 0
                ? repriceBooking(terms, { start: terms.startAt, end })
                : null;
            // A courtesy car back late, not invoiced yet: the partner pays the real days (D40),
            // as for a loan without an end. No fee (D59) nor new date is possible afterwards.
            const late =
              terms.billedToPartner && terms.invoices.length === 0 && now > terms.endAt
                ? repriceBooking(terms, { start: terms.startAt, end: now })
                : null;
            await tx.booking.update({
              where: { id: bookingId },
              data: {
                status,
                ...(end && { endAt: end, plannedEndAt: terms.endAt }),
                ...(price && { totalCents: price.totalCents, discountCents: price.discountCents }),
                ...(late && {
                  endAt: now,
                  totalCents: late.totalCents,
                  discountCents: late.discountCents,
                }),
              },
            });
            if (price && !(terms.billedToPartner && terms.invoices.length === 0)) {
              await reissueInvoice(tx, bookingId, now);
            }
          }
          // A courtesy car is invoiced to the partner at its reception (D40), on the real days.
          if (terms.billedToPartner && terms.invoices.length === 0 && !waitsForOrder) {
            await issueInvoice(tx, bookingId, now);
            partnerInvoiced = true;
          }
          // Back at the agency: available at once, unless staff picks a hold on the report (D53).
          // The form starts on the hold set during the rental, so "available" is a choice.
          // Without the FLEET right the choice is not offered: the hold set during it stays.
          const hold = setHold ? (afterReturn ?? null) : (again.vehicleHold ?? null);
          if (await setVehicleHold(again.vehicleId!, hold, tx)) {
            await logAudit(
              actor,
              {
                action: hold ? "vehicle.hold" : "vehicle.release",
                targetType: "vehicle",
                targetId: again.vehicleId!,
                ...(hold && { details: { hold } }),
              },
              tx,
            );
          }
        }
        return { ok: true, partnerInvoiced } as const;
      }),
    );
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "alreadyDone" }; // double submit
    throw e;
  }
}

/**
 * The odometer of a return recorded without it, typed afterwards (owner request 2026-12-28).
 * Once only, on an empty reading: a report is never edited. A report the customer had signed
 * asks for a new signature, as when damage is added (inspectionDigest).
 */
export async function recordReturnMileage(
  actor: AuditActor,
  bookingId: string,
  mileageKm: number,
  pickupMileageWrong: boolean,
): Promise<Result> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const reports = await tx.inspection.findMany({
      where: { bookingId },
      select: { id: true, kind: true, mileageKm: true },
    });
    const back = reports.find((r) => r.kind === "RETURN");
    const pickup = reports.find((r) => r.kind === "PICKUP");
    if (!back) return { ok: false, error: "notInspectable" };
    if (back.mileageKm !== null) return { ok: false, error: "alreadyDone" };
    const pickupKm = pickup?.mileageKm ?? null;
    const error = checkReturnMileage(pickupKm, mileageKm, pickupMileageWrong);
    if (error) return { ok: false, error };
    if (pickup && pickupKm !== null && pickupKm > mileageKm) {
      await tx.inspection.update({ where: { id: pickup.id }, data: { mileageWrong: true } });
    }
    await tx.inspection.update({ where: { id: back.id }, data: { mileageKm } });
    await logAudit(
      actor,
      {
        action: "inspection.mileage",
        targetType: "booking",
        targetId: bookingId,
        details: { mileageKm },
      },
      tx,
    );
    return { ok: true };
  });
}

/** New damage on a vehicle, optionally tied to the inspection where it was noticed. */
export async function reportDamage(
  actor: AuditActor,
  vehicleId: string,
  input: DamageInput,
  files: File[],
  inspectionId?: string,
): Promise<Result> {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: { id: true },
  });
  if (!vehicle) return { ok: false, error: "invalidForm" };
  const adminId = actor.id;
  if (inspectionId) {
    const inspection = await prisma.inspection.findFirst({
      where: { id: inspectionId, booking: { vehicleId } },
      select: { id: true },
    });
    if (!inspection) return { ok: false, error: "invalidForm" };
  }

  return withPhotos(files, (photos) =>
    prisma.$transaction(async (tx) => {
      // Same lock as a handover (recordInspection): a major damage and a handover of the car
      // at the same time are decided one after the other.
      await lockVehicle(tx, vehicleId);
      const damage = await tx.damage.create({
        data: {
          vehicleId,
          ...input,
          inspectionId,
          reportedById: adminId,
          photos: { create: photos.map((p) => ({ ...p, uploadedById: adminId })) },
        },
        select: { id: true },
      });
      // No free text in the log (AuditDetails rule): the kind of damage only.
      await logAudit(
        actor,
        {
          action: "damage.report",
          targetType: "vehicle",
          targetId: vehicleId,
          details: { damageId: damage.id, severity: input.severity },
        },
        tx,
      );
      return { ok: true } as const;
    }),
  );
}

/** Damage not repaired yet, oldest first: what the walk round the car already knows. */
export function listOpenDamages(vehicleId: string) {
  return prisma.damage.findMany({
    where: { vehicleId, repairId: null },
    orderBy: { reportedAt: "asc" },
    select: {
      id: true,
      part: true,
      markX: true,
      markY: true,
      location: true,
      description: true,
      severity: true,
      reportedAt: true,
    },
  });
}

/** Work done on a vehicle; the damage it fixed is closed (linked to the repair). */
export async function logRepair(
  actor: AuditActor,
  vehicleId: string,
  input: RepairInput,
  files: File[],
): Promise<Result> {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: { id: true },
  });
  if (!vehicle) return { ok: false, error: "invalidForm" };
  const adminId = actor.id;
  const { damageIds, ...repair } = input;

  return withPhotos(files, (photos) =>
    prisma.$transaction(async (tx) => {
      const created = await tx.repair.create({
        data: {
          vehicleId,
          ...repair,
          createdById: adminId,
          photos: { create: photos.map((p) => ({ ...p, uploadedById: adminId })) },
        },
      });
      // Only open damage of this vehicle: an id from another car is ignored.
      const closed = await tx.damage.updateMany({
        where: { id: { in: damageIds }, vehicleId, repairId: null },
        data: { repairId: created.id },
      });
      await logAudit(
        actor,
        {
          action: "repair.log",
          targetType: "vehicle",
          targetId: vehicleId,
          details: { repairId: created.id, damagesClosed: closed.count },
        },
        tx,
      );
      return { ok: true } as const;
    }),
  );
}

/** Everything the admin vehicle page shows, newest first. */
export function getVehicleFile(vehicleId: string) {
  return prisma.vehicle.findUnique({
    where: { id: vehicleId },
    include: {
      damages: {
        orderBy: { reportedAt: "desc" },
        include: {
          photos: photoIds,
          reportedBy: { select: { name: true } },
          inspection: { select: { kind: true, booking: { select: { reference: true } } } },
          repair: { select: { performedAt: true } },
        },
      },
      repairs: {
        orderBy: { performedAt: "desc" },
        include: {
          photos: photoIds,
          createdBy: { select: { name: true } },
          damages: { select: { id: true, part: true, location: true, description: true } },
        },
      },
      // Every booking of the car (the "Bookings" tab), newest first.
      bookings: {
        orderBy: { startAt: "desc" },
        select: {
          id: true,
          reference: true,
          status: true,
          startAt: true,
          endAt: true,
          user: { select: { name: true } },
        },
      },
    },
  });
}

/** Garages already typed on any vehicle, most used first: suggestions of the repair form. */
export async function listKnownGarages(): Promise<string[]> {
  const rows = await prisma.repair.groupBy({
    by: ["garage"],
    where: { garage: { not: null } },
    _count: { garage: true },
    orderBy: { _count: { garage: "desc" } },
    take: 50,
  });
  return rows.flatMap((r) => (r.garage ? [r.garage] : []));
}

/** Admin inspection page: the booking, its vehicle, customer and both reports. */
export function getBookingInspections(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      reference: true,
      status: true,
      expiresAt: true,
      needsApproval: true,
      approvalDueAt: true,
      startAt: true,
      endAt: true,
      plannedEndAt: true,
      createdAt: true,
      flightNumber: true,
      customerNote: true,
      deliveryFeeCents: true,
      options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
      deliveryUnverified: true,
      totalCents: true,
      dailyRateCents: true,
      dailyRateNote: true,
      driverName: true,
      driverLicenseNumber: true,
      driverBirthDate: true,
      billedToPartner: true,
      serviceOrderNumber: true,
      partnerVehiclePlate: true,
      partnerRepairOrder: true,
      depositCents: true,
      discountCents: true,
      discountPercent: true,
      createdByStaffName: true,
      discountRequests: {
        where: { status: "PENDING" },
        select: { id: true, percent: true, totalCents: true },
      },
      cancelledAt: true,
      cancelReason: true,
      cancelNote: true,
      youngDriver: true,
      depositStatus: true,
      depositHeldUntil: true,
      depositCapturedCents: true,
      invoices: { where: { kind: "INVOICE", voidedAt: null }, select: { id: true } },
      charges: {
        select: {
          kind: true,
          amountCents: true,
          quantity: true,
          proposedCents: true,
          note: true,
          createdByStaffName: true,
          createdAt: true,
        },
        orderBy: { kind: "asc" },
      },
      payments: {
        select: {
          id: true,
          method: true,
          amountCents: true,
          paidAt: true,
          recordedByName: true,
          extensionId: true,
        },
        orderBy: { paidAt: "asc" },
      },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          licenseNumber: true,
          birthDate: true,
          licenseIssuedOn: true,
          licenseVerifiedAt: true,
          updatedAt: true,
        },
      },
      vehicle: {
        select: {
          id: true,
          brand: true,
          model: true,
          plate: true,
          category: true,
          imageUrl: true,
          inService: true,
          holdReason: true,
          technicalInspectionDueOn: true,
          ...vehicleBlockers(bookingId),
        },
      },
      inspections: inspectionDetails,
    },
  });
}

/**
 * A customer's booking with its condition reports. Looked up with the user id from the
 * session: null for someone else's booking.
 */
export function getCustomerBookingFile(userId: string, bookingId: string) {
  return prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: {
      id: true,
      totalCents: true,
      discountCents: true,
      discountPercent: true,
      options: { select: { name: true, dailyRateCents: true, unit: true } },
      depositCents: true,
      dailyRateCents: true,
      depositStatus: true,
      depositCapturedCents: true,
      reference: true,
      status: true,
      needsApproval: true,
      createdAt: true,
      startAt: true,
      endAt: true,
      billedToPartner: true,
      // Return fees (D59), read only: no staff name or note for the customer.
      charges: {
        select: { kind: true, amountCents: true, quantity: true },
        orderBy: { kind: "asc" },
      },
      vehicle: {
        select: { brand: true, model: true, plate: true, technicalInspectionDueOn: true },
      },
      inspections: inspectionDetails,
    },
  });
}

/**
 * Storage key of a photo if this user may see it: admins see every photo, a customer the
 * photos of the reports (and damage found in them) of their own bookings. Repair photos and
 * damage reported outside a rental stay staff-only.
 */
export async function findViewablePhoto(user: { id: string; isAdmin: boolean }, photoId: string) {
  const ownBooking = { booking: { userId: user.id } };
  return prisma.photo.findFirst({
    where: {
      id: photoId,
      ...(!user.isAdmin && {
        OR: [{ inspection: ownBooking }, { damage: { inspection: ownBooking } }],
      }),
    },
    select: { storageKey: true, contentType: true },
  });
}
