import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { cancellationAvailability, cancellationFeeCents } from "@/lib/cancellation-request";
import { prisma } from "@/lib/prisma";

// Customer requests to cancel (src/lib/cancellation-request.ts). A request can only be made in
// time (CGL art. 11), so it is a right: staff records it through cancelBooking (which closes the
// request), there is no refusal. Old REJECTED rows (before this rule) are still displayed.
// Refunds are handled by the agency.

const latestRequest = {
  select: { id: true, status: true, createdAt: true, decidedAt: true },
  orderBy: { createdAt: "desc" },
  take: 1,
} as const;

/** What the customer can do on one of their bookings. userId from requireUser(). */
export async function getCancellationState(userId: string, bookingId: string, now: Date) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: {
      status: true,
      startAt: true,
      totalCents: true,
      inspections: { where: { kind: "PICKUP" }, select: { id: true } },
      cancellationRequests: latestRequest,
    },
  });
  if (!booking) return null;
  const latest = booking.cancellationRequests[0] ?? null;
  const availability = cancellationAvailability(
    { status: booking.status, pickedUp: booking.inspections.length > 0, startAt: booking.startAt },
    latest?.status === "PENDING",
    now,
  );
  return {
    latest,
    availability,
    canRequest: availability === "open",
    feeCents: cancellationFeeCents(booking.totalCents),
  };
}

/** The customer asks. Rechecked here; the partial unique index refuses a second pending one. */
export async function requestCancellation(
  userId: string,
  bookingId: string,
  message: string | null,
  now: Date,
): Promise<boolean> {
  const state = await getCancellationState(userId, bookingId, now);
  if (!state?.canRequest) return false;
  try {
    await prisma.cancellationRequest.create({ data: { bookingId, message } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/** The request waiting on a booking, for its back office page. Caller ran requireAdmin(). */
export function getPendingCancellation(bookingId: string) {
  return prisma.cancellationRequest.findFirst({
    where: { bookingId, status: "PENDING" },
    select: {
      id: true,
      message: true,
      createdAt: true,
      booking: { select: { totalCents: true } },
    },
  });
}

/** Requests waiting for staff, oldest first, for the dashboard. Caller ran requireAdmin(). */
export function listPendingCancellationRequests() {
  return prisma.cancellationRequest.findMany({
    where: { status: "PENDING", booking: { status: { in: ["PENDING", "CONFIRMED"] } } },
    select: {
      id: true,
      createdAt: true,
      booking: {
        select: {
          id: true,
          reference: true,
          startAt: true,
          user: { select: { name: true, phone: true } },
          vehicle: { select: { id: true, brand: true, model: true, plate: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}
