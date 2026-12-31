import "server-only";
import { prisma } from "@/lib/prisma";
import { ORDER_SCAN_FIELD } from "@/lib/service-partner";
import { logAudit, type AuditActor } from "./audit";
import { issueInvoice } from "./invoices";
import { saveScan } from "./scans";

// The after-sales tab (SAV, D34 and D40): courtesy cars lent for the partner. A booking waits
// PENDING for the partner's order form (number and plate of the customer's car); validated, it is
// confirmed and its contract goes to the customer; the car's reception (return inspection) issues
// the partner's invoice. Callers have run requireAdmin("BOOKINGS").

/** Courtesy bookings still on or recently closed, the next ones first. */
export function listSavBookings(now: Date) {
  return prisma.booking.findMany({
    where: {
      billedToPartner: true,
      OR: [
        { status: { in: ["PENDING", "CONFIRMED"] } },
        // Closed in the last 60 days: the invoice sent, kept in sight a while.
        { status: "COMPLETED", endAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } },
      ],
    },
    orderBy: [{ startAt: "asc" }],
    take: 200,
    select: {
      id: true,
      reference: true,
      status: true,
      startAt: true,
      endAt: true,
      serviceOrderNumber: true,
      partnerVehiclePlate: true,
      partnerRepairOrder: true,
      user: { select: { name: true } },
      vehicle: { select: { brand: true, model: true, plate: true } },
      inspections: { select: { kind: true } },
      invoices: {
        where: { kind: "INVOICE", extensionId: null, voidedAt: null },
        select: { id: true, number: true },
      },
    },
  });
}

export type SavBooking = Awaited<ReturnType<typeof listSavBookings>>[number];

/** Where a courtesy booking stands, for the tab's sections. */
export function savStage(b: Pick<SavBooking, "status" | "inspections" | "invoices">) {
  if (b.status === "PENDING") return "order" as const;
  if (b.status === "COMPLETED")
    return b.invoices.length > 0 ? ("invoiced" as const) : ("received" as const);
  return b.inspections.some((i) => i.kind === "PICKUP") ? ("out" as const) : ("ready" as const);
}

/**
 * The partner's order form, number, plate and repair-order number checked by staff: the courtesy
 * booking is confirmed.
 * Only while it waits (PENDING): a confirmed booking keeps the number printed on its documents.
 * Car already back (typed in from paper): the booking is closed and the partner invoiced at once.
 */
export async function confirmPartnerOrder(
  actor: AuditActor,
  bookingId: string,
  order: { orderNumber: string; plate: string; repairOrder: string },
  now: Date,
): Promise<"confirmed" | "invoiced" | "notPending"> {
  return prisma.$transaction(async (tx) => {
    // Locked first: a return recorded at the same time is seen here, or sees the order form.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const back =
      (await tx.inspection.count({
        where: { bookingId, kind: "RETURN", booking: { billedToPartner: true } },
      })) > 0;
    const { count } = await tx.booking.updateMany({
      where: { id: bookingId, billedToPartner: true, status: "PENDING" },
      data: {
        serviceOrderNumber: order.orderNumber,
        partnerVehiclePlate: order.plate,
        partnerRepairOrder: order.repairOrder,
        status: back ? "COMPLETED" : "CONFIRMED",
      },
    });
    if (count === 0) return "notPending";
    await logAudit(
      actor,
      { action: "booking.partnerOrder", targetType: "booking", targetId: bookingId },
      tx,
    );
    if (!back) return "confirmed";
    await issueInvoice(tx, bookingId, now);
    return "invoiced";
  });
}

/** Whether this courtesy booking still waits for its order form (confirmPartnerOrder). */
export async function isPartnerOrderPending(bookingId: string): Promise<boolean> {
  const found = await prisma.booking.count({
    where: { id: bookingId, billedToPartner: true, status: "PENDING" },
  });
  return found === 1;
}

/**
 * The order form scanned with the booking (D40), when staff took a photo: false if refused,
 * else the id of the scan kept (null: no photo), so a confirmation refused afterwards removes it.
 */
export async function keepOrderScan(
  actor: AuditActor,
  bookingId: string,
  formData: FormData,
): Promise<{ ok: false } | { ok: true; scanId: string | null }> {
  const file = formData.get(ORDER_SCAN_FIELD);
  if (!(file instanceof File) || file.size === 0) return { ok: true, scanId: null };
  const saved = await saveScan(
    actor,
    {
      kind: "SERVICE_ORDER",
      targetId: bookingId,
      label: null,
      pdf: new Uint8Array(await file.arrayBuffer()),
    },
    new Date(),
  );
  return saved.ok ? { ok: true, scanId: saved.id } : { ok: false };
}
