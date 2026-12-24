import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  NO_RETURN_CHARGES,
  proposeReturnCharges,
  type ChargeProposal,
  type ReturnChargeKind,
  type ReturnChargeSettings,
} from "@/lib/return-charges";
import { logAudit, type AuditActor } from "./audit";
import { reissueInvoice } from "./invoices";

// Return fees (D59): late return and missing fuel. The owner sets the scale (SiteSettings), staff
// decides on each booking once the car is back: a fee is a row of BookingCharge, never edited,
// added to the balance and to the corrected invoice (credit note + new invoice, reissueInvoice).

type Tx = Prisma.TransactionClient;

export async function getReturnChargeSettings(
  db: Tx | typeof prisma = prisma,
): Promise<ReturnChargeSettings> {
  const s = await db.siteSettings.findUnique({
    where: { id: 1 },
    select: {
      lateReturnGraceMinutes: true,
      lateReturnHourCents: true,
      fuelEighthCents: true,
      fuelServiceFeeCents: true,
    },
  });
  return s ?? NO_RETURN_CHARGES;
}

/** Owner only (the caller checked requireOwner()); journalised with the new scale. */
export async function saveReturnChargeSettings(actor: AuditActor, value: ReturnChargeSettings) {
  await prisma.$transaction(async (tx) => {
    await tx.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...value },
      update: value,
    });
    await logAudit(actor, { action: "site.returnFees", targetType: "site", details: value }, tx);
  });
}

export type ChargeError = "chargeNotAllowed" | "chargeExists" | "noteRequired";

const chargeable = {
  status: true,
  reference: true,
  billedToPartner: true,
  endAt: true,
  plannedEndAt: true,
  dailyRateCents: true,
  invoices: {
    where: { kind: "INVOICE" as const, extensionId: null, voidedAt: null },
    select: { id: true },
  },
  inspections: { select: { kind: true, fuelEighths: true, createdAt: true } },
  charges: { select: { kind: true } },
} as const;

type Chargeable = Prisma.BookingGetPayload<{ select: typeof chargeable }>;

/**
 * Fees are charged on a rental that is back (return report saved, COMPLETED) and already invoiced
 * to the customer. A courtesy car (D34) is never charged: the partner's agreed rate covers it.
 */
function canCharge(b: Chargeable | null): b is Chargeable {
  return (
    !!b &&
    b.status === "COMPLETED" &&
    !b.billedToPartner &&
    b.invoices.length > 0 &&
    b.inspections.some((i) => i.kind === "RETURN")
  );
}

function proposalsOf(b: Chargeable, settings: ReturnChargeSettings): ChargeProposal[] {
  const pickup = b.inspections.find((i) => i.kind === "PICKUP") ?? null;
  const returned = b.inspections.find((i) => i.kind === "RETURN") ?? null;
  return proposeReturnCharges({ ...b, pickup, returned }, settings);
}

/**
 * What the booking file offers: the fees proposed by the scale and not decided yet. Empty when
 * the booking cannot be charged or the scale is off.
 */
export async function listChargeProposals(bookingId: string): Promise<ChargeProposal[]> {
  const [b, settings] = await Promise.all([
    prisma.booking.findUnique({ where: { id: bookingId }, select: chargeable }),
    getReturnChargeSettings(),
  ]);
  if (!canCharge(b)) return [];
  const decided = new Set(b.charges.map((c) => c.kind));
  return proposalsOf(b, settings).filter((p) => !decided.has(p.kind));
}

/** The proposal the server computes again for this fee (the page's figure is never trusted). */
export async function proposedChargeCents(bookingId: string, kind: ReturnChargeKind) {
  const [b, settings] = await Promise.all([
    prisma.booking.findUnique({ where: { id: bookingId }, select: chargeable }),
    getReturnChargeSettings(),
  ]);
  if (!canCharge(b)) return null;
  return proposalsOf(b, settings).find((p) => p.kind === kind) ?? null;
}

/**
 * Records the fee staff decided, then corrects the invoice: credit note and new invoice with the
 * fee on its own line, unpaid until the balance is taken (settleBalance). The proposal is
 * computed again here, inside the transaction: a typed amount differing from it needs a note.
 */
export async function addBookingCharge(
  actor: AuditActor,
  bookingId: string,
  kind: ReturnChargeKind,
  decision: { amountCents: number; note: string | null },
  now: Date,
): Promise<{ ok: true; reference: string } | { ok: false; error: ChargeError }> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const b = await tx.booking.findUnique({ where: { id: bookingId }, select: chargeable });
      if (!canCharge(b)) return { ok: false as const, error: "chargeNotAllowed" as const };
      if (b.charges.some((c) => c.kind === kind)) {
        return { ok: false as const, error: "chargeExists" as const };
      }
      const proposal = proposalsOf(b, await getReturnChargeSettings(tx)).find(
        (p) => p.kind === kind,
      );
      // Nothing proposed (scale off, no delay): staff may still charge, with a reason.
      if (decision.amountCents !== proposal?.amountCents && !decision.note) {
        return { ok: false as const, error: "noteRequired" as const };
      }
      const quantity = proposal?.quantity ?? quantityOf(b, kind);
      await tx.bookingCharge.create({
        data: {
          bookingId,
          kind,
          amountCents: decision.amountCents,
          quantity,
          proposedCents: proposal?.amountCents ?? null,
          note: decision.note,
          createdByStaffName: actor.name,
        },
      });
      await reissueInvoice(tx, bookingId, now);
      await logAudit(
        actor,
        {
          action: "booking.chargeAdd",
          targetType: "booking",
          targetId: bookingId,
          details: {
            reference: b.reference,
            kind,
            amountCents: decision.amountCents,
            proposedCents: proposal?.amountCents ?? null,
            ...(decision.note && { note: decision.note }),
          },
        },
        tx,
      );
      return { ok: true as const, reference: b.reference };
    });
  } catch (e) {
    // Two clicks at once: the unique (bookingId, kind) keeps one.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "chargeExists" };
    }
    throw e;
  }
}

/** Hours late or eighths missing as measured, when the scale proposed nothing. */
function quantityOf(b: Chargeable, kind: ReturnChargeKind): number {
  const pickup = b.inspections.find((i) => i.kind === "PICKUP");
  const returned = b.inspections.find((i) => i.kind === "RETURN");
  if (!returned) return 0;
  if (kind === "FUEL") {
    if (pickup?.fuelEighths == null || returned.fuelEighths === null) return 0;
    return Math.max(0, pickup.fuelEighths - returned.fuelEighths);
  }
  if (!b.endAt || b.plannedEndAt) return 0;
  return Math.max(0, Math.ceil((returned.createdAt.getTime() - b.endAt.getTime()) / 3_600_000));
}

/**
 * Withdraws a fee charged by mistake (D59): the row goes (the audit log keeps it), the invoice is
 * corrected again. Already paid: the balance block then offers the refund (settleBalance).
 */
export async function removeBookingCharge(
  actor: AuditActor,
  bookingId: string,
  kind: ReturnChargeKind,
  now: Date,
): Promise<{ ok: true } | { ok: false; error: ChargeError }> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const charge = await tx.bookingCharge.findUnique({
      where: { bookingId_kind: { bookingId, kind } },
      select: { id: true, amountCents: true, booking: { select: { reference: true } } },
    });
    if (!charge) return { ok: false as const, error: "chargeNotAllowed" as const };
    await tx.bookingCharge.delete({ where: { id: charge.id } });
    await reissueInvoice(tx, bookingId, now);
    await logAudit(
      actor,
      {
        action: "booking.chargeRemove",
        targetType: "booking",
        targetId: bookingId,
        details: { reference: charge.booking.reference, kind, amountCents: charge.amountCents },
      },
      tx,
    );
    return { ok: true as const };
  });
}
