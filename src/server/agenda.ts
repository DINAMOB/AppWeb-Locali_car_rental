import "server-only";
import { createTranslator } from "next-intl";
import { buildAgenda, type AgendaBooking } from "@/lib/agenda";
import { env } from "@/lib/env";
import { isDepositSecured } from "@/lib/deposit";
import { agencyToday, licenseVerifiedFor } from "@/lib/fleet-care";
import { buildICalendar, type CalendarEvent } from "@/lib/ical";
import { currentMileage, maintenanceAlerts, nextServiceKm } from "@/lib/maintenance";
import { isPaperRental } from "@/lib/paper-booking";
import { prisma } from "@/lib/prisma";
import { agencyDateTime } from "@/lib/rental-search";
import fr from "../../messages/fr.json";
import { expireStaleBookings } from "./bookings";
import { endsAfter, knownEnd } from "@/lib/open-end";

const DAY_MS = 86_400_000;
/** Days listed after today on the dashboard. */
const UPCOMING_DAYS = 7;
/** Days listed after today on the task list (/admin/tasks): about two months. */
export const TASK_LIST_DAYS = 62;
const FEED_DAYS_BACK = 30;
const FEED_DAYS_AHEAD = 365;
/** A departure or a return is a moment: shown as a short event in the calendar. */
const FEED_EVENT_MINUTES = 30;

const vehicleFields = { id: true, brand: true, model: true, plate: true } as const;

/** Staff to-do list, `days` after today. Callers have run requireAdmin(). */
export async function getAgenda(now: Date, days = UPCOMING_DAYS) {
  await expireStaleBookings(now);
  const today = agencyToday(now);
  const start = agencyDateTime(today, "00:00")!;
  const horizon = new Date(start.getTime() + (days + 1) * DAY_MS);
  const [bookings, appointments] = await Promise.all([
    prisma.booking.findMany({
      where: {
        OR: [
          // Not closed yet, however old: a car not brought back must stay on the list.
          { status: { in: ["PENDING", "CONFIRMED"] }, startAt: { lt: horizon } },
          // Closed today: shown as done.
          { status: "COMPLETED", endAt: { gte: start, lt: horizon } },
        ],
      },
      select: {
        id: true,
        reference: true,
        status: true,
        startAt: true,
        endAt: true,
        vehicle: { select: vehicleFields },
        user: {
          select: {
            name: true,
            phone: true,
            licenseVerifiedAt: true,
            licenseNumber: true,
            birthDate: true,
          },
        },
        inspections: { select: { kind: true, createdAt: true } },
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
      },
    }),
    prisma.vehicleAppointment.findMany({
      where: { startAt: { gte: start, lt: horizon } },
      select: { id: true, kind: true, startAt: true, vehicle: { select: vehicleFields } },
    }),
  ]);
  const rows: AgendaBooking[] = bookings.map((b) => ({
    id: b.id,
    reference: b.reference,
    startAt: b.startAt,
    endAt: b.endAt,
    vehicle: b.vehicle,
    customer: { name: b.user.name, phone: b.user.phone },
    pickedUp: b.inspections.some((i) => i.kind === "PICKUP"),
    returned: b.inspections.some((i) => i.kind === "RETURN"),
    unconfirmed: b.status === "PENDING",
    // Same rules as the handover (recordInspection): a corrected invoice whose balance is still
    // due, or an extension not paid, waits for a payment. A courtesy car has neither deposit nor
    // payment at the counter.
    nextStep: !licenseVerifiedFor(b)
      ? "license"
      : b.billedToPartner
        ? "inspection"
        : !isDepositSecured(b.depositStatus)
          ? "deposit"
          : b.extensions.length > 0 ||
              !b.invoices.some((i) => (i.content as { payment?: unknown }).payment !== null)
            ? "payment"
            : "inspection",
    pickedUpAt: b.inspections.find((i) => i.kind === "PICKUP")?.createdAt ?? null,
    returnedAt: b.inspections.find((i) => i.kind === "RETURN")?.createdAt ?? null,
  }));
  return buildAgenda(rows, appointments, today, days);
}

/** A return without its odometer is asked for during this time, then only on its booking. */
const MILEAGE_REMINDER_DAYS = 30;

/**
 * Cars back without their odometer read, newest first (owner request 2026-12-28): the return is
 * never stopped by it, the reminder stays on the task list. Nothing once the car left again (its
 * new reading replaces it), nor for a rental on paper (D28).
 */
export async function listReturnsWithoutMileage(now: Date) {
  const reports = await prisma.inspection.findMany({
    where: {
      kind: "RETURN",
      mileageKm: null,
      createdAt: { gte: new Date(now.getTime() - MILEAGE_REMINDER_DAYS * DAY_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      booking: {
        select: {
          id: true,
          reference: true,
          createdAt: true,
          startAt: true,
          vehicle: {
            select: {
              ...vehicleFields,
              bookings: {
                where: { inspections: { some: {} } },
                select: { inspections: { select: { createdAt: true } } },
              },
            },
          },
        },
      },
    },
  });
  return reports.flatMap(({ createdAt, booking }) => {
    const { bookings, ...vehicle } = booking.vehicle;
    const leftAgain = bookings.some((b) => b.inspections.some((i) => i.createdAt > createdAt));
    return leftAgain || isPaperRental(booking)
      ? []
      : [{ id: booking.id, reference: booking.reference, vehicle, returnedAt: createdAt }];
  });
}

/** Maintenance state of the active fleet, or of one vehicle (active or not). */
export async function listMaintenance(now: Date, vehicleId?: string) {
  const vehicles = await prisma.vehicle.findMany({
    where: vehicleId ? { id: vehicleId } : { active: true },
    select: {
      ...vehicleFields,
      technicalInspectionDueOn: true,
      insurerName: true,
      insurancePolicyNumber: true,
      insuranceExcessCents: true,
      inService: true,
      holdReason: true,
      outOfServiceSince: true,
      // A major damage not repaired yet keeps the car in (operationalVehicle).
      _count: { select: { damages: { where: { repairId: null, severity: "MAJOR" } } } },
      serviceIntervalKm: true,
      lastServiceKm: true,
      repairs: {
        where: { mileageKm: { not: null } },
        orderBy: { mileageKm: "desc" },
        take: 1,
        select: { mileageKm: true },
      },
      bookings: {
        where: { inspections: { some: {} } },
        orderBy: { startAt: "desc" },
        take: 3,
        // A handover reading found wrong at return is not the car's mileage.
        select: { inspections: { where: { mileageWrong: false }, select: { mileageKm: true } } },
      },
    },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
  });
  const today = agencyToday(now);
  return vehicles.map((v) => {
    const currentKm = currentMileage([
      v.lastServiceKm,
      ...v.repairs.map((r) => r.mileageKm),
      ...v.bookings.flatMap((b) => b.inspections.map((i) => i.mileageKm)),
    ]);
    return {
      vehicle: { id: v.id, brand: v.brand, model: v.model, plate: v.plate },
      technicalInspectionDueOn: v.technicalInspectionDueOn,
      insurance: {
        insurerName: v.insurerName,
        policyNumber: v.insurancePolicyNumber,
        excessCents: v.insuranceExcessCents,
      },
      inService: v.inService,
      holdReason: v.holdReason,
      outOfServiceSince: v.outOfServiceSince,
      majorDamage: v._count.damages > 0,
      currentKm,
      nextServiceKm: nextServiceKm(v),
      alerts: maintenanceAlerts(v, currentKm, today),
    };
  });
}

/** Window of the fleet calendar: a month back, a year ahead. */
export function fleetCalendarWindow(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(now.getTime() - FEED_DAYS_BACK * DAY_MS),
    to: new Date(now.getTime() + FEED_DAYS_AHEAD * DAY_MS),
  };
}

/** Fleet calendar as iCalendar, subscribed to from Google Calendar ("Add from URL"). */
export async function buildFleetCalendar(now: Date): Promise<string> {
  const { name, events } = await fleetCalendarEvents(now);
  return buildICalendar(name, events, now);
}

/**
 * Events of the fleet calendar (iCalendar feed and Google Calendar sync, src/server/google-calendar.ts).
 * No customer name, phone or staff note: the text ends up on Google's servers, the reference is
 * enough to find the booking. Staff language is French (the default locale).
 */
export async function fleetCalendarEvents(
  now: Date,
): Promise<{ name: string; events: CalendarEvent[] }> {
  const t = createTranslator({ locale: "fr", messages: fr, namespace: "Agenda.feed" });
  const tKind = createTranslator({ locale: "fr", messages: fr, namespace: "Appointments.kind" });
  const { from, to } = fleetCalendarWindow(now);
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const [bookings, appointments, maintenance] = await Promise.all([
    prisma.booking.findMany({
      where: {
        status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
        ...endsAfter(from, true),
        startAt: { lt: to },
      },
      select: {
        id: true,
        reference: true,
        startAt: true,
        endAt: true,
        vehicle: { select: vehicleFields },
      },
    }),
    prisma.vehicleAppointment.findMany({
      where: { endAt: { gte: from }, startAt: { lt: to } },
      select: {
        id: true,
        kind: true,
        startAt: true,
        endAt: true,
        vehicle: { select: vehicleFields },
      },
    }),
    listMaintenance(now),
  ]);
  type Named = { brand: string; model: string; plate: string };
  const name = (v: Named) => `${v.brand} ${v.model} (${v.plate})`;
  const moment = (at: Date) => ({
    start: at,
    end: new Date(at.getTime() + FEED_EVENT_MINUTES * 60_000),
  });
  const events: CalendarEvent[] = [
    ...bookings.flatMap((b): CalendarEvent[] => {
      const url = `${site}/fr/admin/bookings/${b.id}`;
      const values = { vehicle: name(b.vehicle), reference: b.reference };
      return [
        {
          uid: `booking-${b.id}-start@locali`,
          summary: t("departure", values),
          url,
          ...moment(b.startAt),
        },
        // A courtesy car lent without an end (SAV) has no return to show yet.
        ...(b.endAt
          ? [
              {
                uid: `booking-${b.id}-end@locali`,
                summary: t("return", values),
                url,
                ...moment(b.endAt),
              },
            ]
          : []),
      ];
    }),
    ...appointments.map((a): CalendarEvent => ({
      uid: `appointment-${a.id}@locali`,
      summary: t(knownEnd(a.endAt) ? "appointment" : "appointmentOpen", {
        kind: tKind(a.kind),
        vehicle: name(a.vehicle),
      }),
      url: `${site}/fr/admin/vehicles/${a.vehicle.id}`,
      // No known end: its start only, never an event running until the year 9999.
      ...(knownEnd(a.endAt) ? { start: a.startAt, end: a.endAt } : moment(a.startAt)),
    })),
    ...maintenance.flatMap((m): CalendarEvent[] => {
      const url = `${site}/fr/admin/vehicles/${m.vehicle.id}`;
      const vehicle = name(m.vehicle);
      return [
        ...(m.technicalInspectionDueOn
          ? [
              {
                uid: `inspection-${m.vehicle.id}@locali`,
                summary: t("inspection", { vehicle }),
                url,
                day: m.technicalInspectionDueOn.toISOString().slice(0, 10),
              },
            ]
          : []),
        // Mileage has no date: shown on the current day until staff records the servicing.
        ...m.alerts.flatMap((alert) =>
          alert.kind === "service"
            ? [
                {
                  uid: `service-${m.vehicle.id}@locali`,
                  summary: t("service", { vehicle, km: alert.dueKm }),
                  url,
                  day: agencyToday(now),
                },
              ]
            : [],
        ),
      ];
    }),
  ];
  return { name: t("name"), events };
}
