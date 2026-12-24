import "server-only";
import {
  incidentNextStatuses,
  INCIDENT_TEXT_MAX,
  type IncidentInput,
  type IncidentStatus,
} from "@/lib/incident";
import { prisma } from "@/lib/prisma";
import { logAudit, type AuditActor } from "./audit";
import { setVehicleHold } from "./vehicles";

// Rental incidents (D63). Staff only: the caller has run requireAdmin("BOOKINGS").

/** The incidents of one booking, newest first. */
export function listBookingIncidents(bookingId: string) {
  return prisma.bookingIncident.findMany({
    where: { bookingId },
    orderBy: { occurredAt: "desc" },
    select: {
      id: true,
      kind: true,
      status: true,
      occurredAt: true,
      place: true,
      description: true,
      thirdParty: true,
      policeReport: true,
      towed: true,
      createdByName: true,
      createdAt: true,
      closedAt: true,
      closedByName: true,
      closingNote: true,
    },
  });
}

export type IncidentError = "unknownBooking" | "statusChanged" | "noteRequired";

/**
 * Declares an incident on a booking, for the car it is on. `holdVehicle`: the car goes out of
 * service at once ("Out of order", D49), until staff changes its state. One transaction, audited.
 */
export async function reportIncident(
  actor: AuditActor,
  bookingId: string,
  input: IncidentInput,
): Promise<{ ok: true; id: string } | { ok: false; error: IncidentError }> {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { vehicleId: true },
    });
    if (!booking) return { ok: false as const, error: "unknownBooking" as const };
    const { holdVehicle, ...fields } = input;
    const created = await tx.bookingIncident.create({
      data: { ...fields, bookingId, vehicleId: booking.vehicleId, createdByName: actor.name },
      select: { id: true },
    });
    // Already held for another reason: kept as it is (setVehicleHold changes nothing then).
    if (holdVehicle) await setVehicleHold(booking.vehicleId, "OUT_OF_ORDER", tx);
    await logAudit(
      actor,
      {
        action: "incident.report",
        targetType: "booking",
        targetId: bookingId,
        details: { kind: input.kind, holdVehicle },
      },
      tx,
    );
    return { ok: true as const, id: created.id };
  });
}

/**
 * Moves an incident on (open → in progress → closed, or reopened). Closing needs its outcome
 * (`note`). Conditional on the status read: two clicks at once change it once.
 */
export async function setIncidentStatus(
  actor: AuditActor,
  bookingId: string,
  incidentId: string,
  to: IncidentStatus,
  note: string | null,
  now: Date,
): Promise<{ ok: true } | { ok: false; error: IncidentError }> {
  const closingNote = note?.trim().slice(0, INCIDENT_TEXT_MAX) || null;
  if (to === "CLOSED" && !closingNote) return { ok: false, error: "noteRequired" };
  return prisma.$transaction(async (tx) => {
    const incident = await tx.bookingIncident.findFirst({
      where: { id: incidentId, bookingId },
      select: { status: true },
    });
    if (!incident || !incidentNextStatuses(incident.status).includes(to)) {
      return { ok: false as const, error: "statusChanged" as const };
    }
    const { count } = await tx.bookingIncident.updateMany({
      where: { id: incidentId, status: incident.status },
      data:
        to === "CLOSED"
          ? { status: to, closedAt: now, closedByName: actor.name, closingNote }
          : { status: to, closedAt: null, closedByName: null, closingNote: null },
    });
    if (count !== 1) return { ok: false as const, error: "statusChanged" as const };
    await logAudit(
      actor,
      {
        action: "incident.update",
        targetType: "booking",
        targetId: bookingId,
        details: { from: incident.status, to },
      },
      tx,
    );
    return { ok: true as const };
  });
}
