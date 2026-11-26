// When a vehicle needs its technical inspection or its servicing. Insurance is automatic (D32).
// Pure: pages, feed and tests.

export const DEFAULT_SERVICE_INTERVAL_KM = 10_000;
/** The alert starts this long before the due date or mileage, to leave time to book a garage. */
const INSPECTION_WARNING_DAYS = 30;
const SERVICE_WARNING_KM = 1_000;

const DAY_MS = 86_400_000;

export type MaintenanceVehicle = {
  technicalInspectionDueOn: Date | null;
  serviceIntervalKm: number;
  lastServiceKm: number | null;
};

/** Mileage at which the next servicing is due. No servicing yet: counted from a new car. */
export const nextServiceKm = (v: MaintenanceVehicle) =>
  (v.lastServiceKm ?? 0) + v.serviceIntervalKm;

/** Highest odometer reading known: condition reports, repairs, last servicing. Null if none. */
export function currentMileage(readings: (number | null | undefined)[]): number | null {
  const known = readings.filter((km): km is number => typeof km === "number");
  return known.length > 0 ? Math.max(...known) : null;
}

export type MaintenanceAlert =
  | { kind: "inspection"; dueOn: string; overdue: boolean }
  | { kind: "service"; dueKm: number; currentKm: number; overdue: boolean };

/** A @db.Date read back by Prisma (midnight UTC) as YYYY-MM-DD. */
const calendarDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Whether the technical inspection is still valid on the planned return day (agency day,
 * YYYY-MM-DD): a car whose inspection runs out during the rental cannot be handed over. Not
 * filled in: not blocking, the dashboard asks for it instead.
 */
export function inspectionCovers(dueOn: Date | null, returnDay: string): boolean {
  return dueOn === null || calendarDay(dueOn) >= returnDay;
}

/** `today`: calendar day at the agency, YYYY-MM-DD. */
export function maintenanceAlerts(
  vehicle: MaintenanceVehicle,
  currentKm: number | null,
  today: string,
): MaintenanceAlert[] {
  const alerts: MaintenanceAlert[] = [];
  if (vehicle.technicalInspectionDueOn) {
    const dueOn = calendarDay(vehicle.technicalInspectionDueOn);
    const days = (Date.parse(dueOn) - Date.parse(today)) / DAY_MS;
    if (days <= INSPECTION_WARNING_DAYS) {
      alerts.push({ kind: "inspection", dueOn, overdue: days < 0 });
    }
  }
  if (currentKm !== null) {
    const dueKm = nextServiceKm(vehicle);
    if (currentKm >= dueKm - SERVICE_WARNING_KM) {
      alerts.push({ kind: "service", dueKm, currentKm, overdue: currentKm >= dueKm });
    }
  }
  return alerts;
}
