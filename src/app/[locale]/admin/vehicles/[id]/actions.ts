"use server";

import { sendPartnerInvoice } from "@/server/booking-documents";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  parseDamageForm,
  parseInspectionForm,
  parseReportDamages,
  parseRepairForm,
  type FleetCareError,
  type InspectionKind,
  parseEurosToCents,
} from "@/lib/fleet-care";
import { MAX_DAILY_RATE_CENTS } from "@/lib/agency-rate";
import { parseAppointmentForm, type AppointmentError } from "@/lib/appointments";
import {
  createAppointment,
  deleteAppointment,
  endAppointmentNow,
  updateAppointment,
} from "@/server/appointments";
import { logAudit } from "@/server/audit";
import { parseDrawing } from "@/lib/signature-drawing";
import { signatureContext } from "@/server/contracts";
import type { AdminActionState, AdminFormState } from "@/lib/admin-action";
import { requireAdmin, staffRouteAllowed } from "@/server/auth";
import { notFound } from "next/navigation";
import { logRepair, recordInspection, reportDamage } from "@/server/fleet-care";
import { setDailyRate, setVehicleHold, setVehicleVisible } from "@/server/vehicles";
import { VEHICLE_HOLDS } from "@/lib/vehicle-state";
import { deleteVehicle, restoreVehicle, retireVehicle } from "@/server/vehicle-removal";
import { redirect } from "@/i18n/navigation";
import { routing, toLocale } from "@/i18n/routing";

// Vehicle file actions (condition reports, damage, repairs). Admin only: each one checks the
// role itself, the forms being shown only to admins is not a protection. Condition reports (and
// the damage found in them) take BOOKINGS or FLEET; everything else FLEET.

export type FleetCareState = { error?: FleetCareError; saved?: boolean };

const isId = (v: unknown): v is string => z.uuid().safeParse(v).success;

/**
 * Pick-up and return reports are the counter's work, done from the booking page (BOOKINGS) as
 * well as by the fleet staff (FLEET): either right is enough. Same 404 as requireAdmin otherwise.
 */
async function requireCounterOrFleet() {
  const session = await requireAdmin();
  if (!(await staffRouteAllowed(session, ["BOOKINGS", "FLEET"]))) notFound();
  return session;
}
const photosOf = (formData: FormData) =>
  formData.getAll("photos").filter((f): f is File => f instanceof File);

/** Bound to a booking and a kind in the page. */
export async function recordInspectionAction(
  bookingId: string,
  kind: InspectionKind,
  pageLocale: string,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  const session = await requireCounterOrFleet();
  if (!isId(bookingId) || (kind !== "PICKUP" && kind !== "RETURN")) return { error: "invalidForm" };
  const input = parseInspectionForm(formData, kind);
  if (!input.ok) return { error: input.error };
  const damages = parseReportDamages(formData);
  if (!damages.ok) return { error: damages.error };
  const drawing = parseDrawing(formData.get("drawing"));
  // The car's state after the return (D53) is the fleet's (setVehicleHold): without FLEET the
  // state it had stays, whatever the form sent.
  const fleet = await staffRouteAllowed(session, ["FLEET"]);

  const result = await recordInspection(
    session.user,
    bookingId,
    kind,
    input.value,
    photosOf(formData),
    {
      setHold: fleet,
      damages: damages.value,
      // The customer signed on this device, or not yet: later, there or from their account (D68).
      ...(drawing && { signature: { drawing, context: signatureContext(await headers()) } }),
    },
  );
  if (!result.ok) {
    // Major damage found at the pick-up: kept on the car, the page now says what holds it in.
    if (result.error === "vehicleDamaged") refresh();
    return { error: result.error };
  }
  // Courtesy car back (D40): its invoice goes to the partner now, in the agency's language.
  if (result.partnerInvoiced) await sendPartnerInvoice(bookingId, routing.defaultLocale);
  // The report has its own page: once saved, back to the booking.
  return redirect({ href: `/admin/bookings/${bookingId}`, locale: toLocale(pageLocale) });
}

/** Bound to a vehicle, and to the inspection when the damage was found during one. */
export async function reportDamageAction(
  vehicleId: string,
  inspectionId: string | null,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  // Damage found at a return report is part of it (booking page): the counter may add it too.
  const { user } =
    inspectionId === null ? await requireAdmin("FLEET") : await requireCounterOrFleet();
  if (!isId(vehicleId) || (inspectionId !== null && !isId(inspectionId))) {
    return { error: "invalidForm" };
  }
  const input = parseDamageForm(formData);
  if (!input.ok) return { error: input.error };

  const result = await reportDamage(
    user,
    vehicleId,
    input.value,
    photosOf(formData),
    inspectionId ?? undefined,
  );
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: true };
}

/** Bound to a vehicle in the page. */
export async function logRepairAction(
  vehicleId: string,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(vehicleId)) return { error: "invalidForm" };
  const input = parseRepairForm(formData);
  if (!input.ok) return { error: input.error };

  const result = await logRepair(user, vehicleId, input.value, photosOf(formData));
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: true };
}

export type AppointmentState = { error?: AppointmentError; references?: string[]; saved?: boolean };

/** Bound to the vehicle in the page. Refused over a PENDING/CONFIRMED booking (references listed). */
export async function createAppointmentAction(
  vehicleId: string,
  _prev: AppointmentState,
  formData: FormData,
): Promise<AppointmentState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(vehicleId)) return { error: "invalidForm" };
  const input = parseAppointmentForm(formData);
  if (!input.ok) return { error: input.error };

  const result = await createAppointment(user.id, vehicleId, input.value, new Date());
  if (!result.ok) return { error: result.error, references: result.references };
  await logAudit(user, {
    action: "appointment.create",
    targetType: "vehicle",
    targetId: vehicleId,
    details: { kind: input.value.kind, startAt: input.value.startAt.toISOString() },
  });
  refresh();
  return { saved: true };
}

/** Deletes from the edit dialog, then back to the calendar of the month shown. */
export async function deleteAppointmentFromDialogAction(
  appointmentId: string,
  back: string,
  pageLocale: string,
): Promise<AdminFormState> {
  const result = await deleteAppointmentAction(appointmentId);
  if (result.error) return result;
  // Only a calendar address of this site (built by the page).
  const target = back.startsWith("/admin/vehicles/") ? back : "/admin/vehicles";
  return redirect({ href: target, locale: toLocale(pageLocale) });
}

/** Bound to one appointment in its edit dialog: new kind, dates and notes. */
export async function updateAppointmentAction(
  appointmentId: string,
  _prev: AppointmentState,
  formData: FormData,
): Promise<AppointmentState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(appointmentId)) return { error: "invalidForm" };
  const input = parseAppointmentForm(formData);
  if (!input.ok) return { error: input.error };
  const result = await updateAppointment(appointmentId, input.value, new Date());
  if (!result.ok) return { error: result.error, references: result.references };
  await logAudit(user, {
    action: "appointment.update",
    targetType: "vehicle",
    targetId: result.vehicleId,
    details: {
      kind: input.value.kind,
      startAt: input.value.startAt.toISOString(),
      endAt: input.value.endAt.toISOString(),
    },
  });
  refresh();
  return { saved: true };
}

/** Bound to one appointment in the page. */
export async function deleteAppointmentAction(appointmentId: string): Promise<AdminActionState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(appointmentId)) return { error: "invalidForm" };
  const deleted = await deleteAppointment(appointmentId);
  if (deleted) {
    await logAudit(user, {
      action: "appointment.delete",
      targetType: "vehicle",
      targetId: deleted.vehicleId,
      details: { kind: deleted.kind, startAt: deleted.startAt.toISOString() },
    });
  }
  refresh();
  return {};
}

/** Bound in the page: the state chosen in the list (D49), "IN_SERVICE" to put it back in service. */
export async function setVehicleHoldAction(
  vehicleId: string,
  _state: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("FLEET");
  const parsed = z
    .object({
      vehicleId: z.uuid(),
      hold: z.enum([...VEHICLE_HOLDS, "IN_SERVICE"]).optional(),
      // "Shown on the site" (Vehicle.active), in the same dialog: absent = unchanged.
      visible: z.enum(["on", "off"]).optional(),
      // The appointment under way (garage, inspection, unavailable), ended now: it shows first.
      endAppointment: z.uuid().optional(),
    })
    .safeParse({
      vehicleId,
      hold: form.get("hold") ?? undefined,
      visible: form.get("visible") ?? undefined,
      endAppointment: form.get("endAppointment") ?? undefined,
    });
  if (!parsed.success) return { error: "invalidForm" };
  const { hold: picked, visible, endAppointment } = parsed.data;
  if (endAppointment) {
    const ended = await endAppointmentNow(endAppointment, vehicleId, new Date());
    if (!ended) return { error: "statusChanged" };
    await logAudit(user, {
      action: "appointment.end",
      targetType: "vehicle",
      targetId: vehicleId,
      details: { kind: ended.kind, plannedEndAt: ended.endAt.toISOString() },
    });
  }
  if (picked) {
    const hold = picked === "IN_SERVICE" ? null : picked;
    if (!(await setVehicleHold(vehicleId, hold))) return { error: "statusChanged" };
    await logAudit(user, {
      action: hold ? "vehicle.hold" : "vehicle.release",
      targetType: "vehicle",
      targetId: vehicleId,
      ...(hold && { details: { hold } }),
    });
  }
  if (visible) {
    if (!(await setVehicleVisible(vehicleId, visible === "on"))) return { error: "statusChanged" };
    await logAudit(user, {
      action: "vehicle.update",
      targetType: "vehicle",
      targetId: vehicleId,
      details: { fields: ["active"], active: visible === "on" },
    });
  }
  refresh();
  return { done: true };
}

/**
 * "Delete the vehicle", then back to the fleet list. Never rented and nothing on file: erased.
 * Otherwise its documents must be kept (docs/legal.md section 4): it leaves the fleet instead,
 * hidden everywhere (owner request: one delete button for every car).
 */
export async function deleteVehicleAction(
  vehicleId: string,
  pageLocale: string,
): Promise<AdminActionState> {
  const { user } = await requireAdmin("FLEET");
  if (!z.uuid().safeParse(vehicleId).success) return { error: "invalidForm" };
  const result = await deleteVehicle(vehicleId);
  if (!result.ok && (result.error === "hasBookings" || result.error === "hasHistory")) {
    const retired = await retireVehicle(vehicleId, new Date());
    if (!retired.ok) return { error: retired.error };
    await logAudit(user, { action: "vehicle.retire", targetType: "vehicle", targetId: vehicleId });
    return redirect({ href: "/admin/vehicles", locale: toLocale(pageLocale) });
  }
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "vehicle.delete",
    targetType: "vehicle",
    targetId: vehicleId,
    details: { plate: result.plate },
  });
  return redirect({ href: "/admin/vehicles", locale: toLocale(pageLocale) });
}

/** Back in the fleet (still hidden from the site until its form shows it). */
export async function restoreVehicleAction(vehicleId: string): Promise<AdminActionState> {
  const { user } = await requireAdmin("FLEET");
  if (!z.uuid().safeParse(vehicleId).success) return { error: "invalidForm" };
  const result = await restoreVehicle(vehicleId);
  if (!result.ok) return { error: result.error };
  await logAudit(user, { action: "vehicle.restore", targetType: "vehicle", targetId: vehicleId });
  refresh();
  return {};
}

/** Quick change of the daily rate from the vehicle page: later bookings only. */
export async function setDailyRateAction(
  vehicleId: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(vehicleId)) return { error: "invalidForm" };
  const raw = formData.get("dailyRate");
  const cents = typeof raw === "string" ? parseEurosToCents(raw) : null;
  if (cents === null || cents === 0 || cents > MAX_DAILY_RATE_CENTS) {
    return { error: "invalidAmount" };
  }
  const before = await setDailyRate(vehicleId, cents);
  if (before === null) return { error: "unknownVehicle" };
  if (before !== cents) {
    await logAudit(user, {
      action: "vehicle.update",
      targetType: "vehicle",
      targetId: vehicleId,
      details: { fields: ["dailyRateCents"], fromCents: before, toCents: cents },
    });
  }
  refresh();
  return { done: true };
}
