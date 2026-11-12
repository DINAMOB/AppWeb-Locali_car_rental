// When a vehicle needs its technical inspection, its servicing or its insurance renewed.
// Pure: pages, feed and tests.

export const DEFAULT_SERVICE_INTERVAL_KM = 10_000;
/** The alert starts this long before the due date or mileage, to leave time to book a garage. */
const INSPECTION_WARNING_DAYS = 30;
/** Same lead time for the insurance: a renewal certificate takes a few days. */
const INSURANCE_WARNING_DAYS = 30;
const SERVICE_WARNING_KM = 1_000;

const DAY_MS = 86_400_000;

export type MaintenanceVehicle = {
  technicalInspectionDueOn: Date | null;
  serviceIntervalKm: number;
  lastServiceKm: number | null;
  /** Absent: the caller does not track insurance (no alert). */
  insuranceExpiresOn?: Date | null;
  insurancePolicyNumber?: string | null;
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
  | { kind: "service"; dueKm: number; currentKm: number; overdue: boolean }
  /** expiresOn null: no policy filled in for this vehicle. */
  | { kind: "insurance"; expiresOn: string | null; overdue: boolean };

/** A @db.Date read back by Prisma (midnight UTC) as YYYY-MM-DD. */
const calendarDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Whether the insurance still covers the vehicle on the planned return day (agency day,
 * YYYY-MM-DD). Not filled in: not blocking, the dashboard asks for it instead.
 */
export function insuranceCovers(expiresOn: Date | null, returnDay: string): boolean {
  return expiresOn === null || calendarDay(expiresOn) >= returnDay;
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
  if (vehicle.insuranceExpiresOn !== undefined) {
    if (vehicle.insuranceExpiresOn === null || !vehicle.insurancePolicyNumber) {
      alerts.push({ kind: "insurance", expiresOn: null, overdue: true });
    } else {
      const expiresOn = calendarDay(vehicle.insuranceExpiresOn);
      const days = (Date.parse(expiresOn) - Date.parse(today)) / DAY_MS;
      if (days <= INSURANCE_WARNING_DAYS) {
        alerts.push({ kind: "insurance", expiresOn, overdue: days < 0 });
      }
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
