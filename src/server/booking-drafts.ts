import "server-only";
import { draftCutoff, readDraftQuery } from "@/lib/booking-draft";
import { prisma } from "@/lib/prisma";

// Drafts of agency bookings (D55, src/lib/booking-draft.ts). Callers check the BOOKINGS right.
// A draft holds nothing: the car stays free until a booking is ordered.

export type SaveDraftResult = { ok: true } | { ok: false; error: "invalidForm" };

/** Saves the steps as they are, replacing this customer's draft if there is one. */
export async function saveBookingDraft(
  staff: { id: string; name: string },
  rawQuery: string,
): Promise<SaveDraftResult> {
  const draft = readDraftQuery(rawQuery);
  if (!draft) return { ok: false, error: "invalidForm" };
  const [customer, vehicle] = await Promise.all([
    prisma.user.findFirst({ where: { id: draft.clientId, deletedAt: null }, select: { id: true } }),
    draft.vehicleId
      ? prisma.vehicle.findUnique({ where: { id: draft.vehicleId }, select: { id: true } })
      : null,
  ]);
  if (!customer) return { ok: false, error: "invalidForm" };
  const data = {
    vehicleId: vehicle?.id ?? null,
    query: draft.query,
    savedById: staff.id,
    savedByName: staff.name,
  };
  await prisma.bookingDraft.upsert({
    where: { customerId: customer.id },
    create: { customerId: customer.id, ...data },
    update: data,
  });
  return { ok: true };
}

/** Every draft still kept, the latest first, with what the list shows. */
export function listBookingDrafts(now: Date) {
  return prisma.bookingDraft.findMany({
    where: { updatedAt: { gte: draftCutoff(now) }, customer: { deletedAt: null } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      query: true,
      savedByName: true,
      updatedAt: true,
      customer: { select: { name: true } },
      vehicle: { select: { brand: true, model: true, plate: true } },
    },
  });
}

/** Staff throws a draft away. Nothing else changes. */
export async function deleteBookingDraft(id: string): Promise<void> {
  await prisma.bookingDraft.deleteMany({ where: { id } });
}

/** The customer's booking is ordered: their draft has done its job. */
export async function clearCustomerDraft(customerId: string): Promise<void> {
  await prisma.bookingDraft.deleteMany({ where: { customerId } });
}

/** Drafts not saved again for DRAFT_RETENTION_DAYS (scheduled task). Returns the count. */
export async function purgeStaleDrafts(now: Date): Promise<number> {
  const { count } = await prisma.bookingDraft.deleteMany({
    where: { updatedAt: { lt: draftCutoff(now) } },
  });
  return count;
}
