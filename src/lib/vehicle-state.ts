// What a vehicle is doing now, for the back office badges (D49). Pure: tests. Order matters: a car
// out with a customer is "rented" even when hidden from the site meanwhile.

import { agencyDayAndTime } from "./rental-search";

/** Mirrors the Prisma enum VehicleHold: why staff keeps the car in (vehicle page). */
export const VEHICLE_HOLDS = [
  "WAITING",
  "GARAGE",
  "TECHNICAL_INSPECTION",
  "UNAVAILABLE",
  "OUT_OF_ORDER",
] as const;
export type VehicleHold = (typeof VEHICLE_HOLDS)[number];

export const VEHICLE_STATES = [
  "rented",
  "waiting",
  "garage",
  "technicalInspection",
  "unavailable",
  "outOfOrder",
  "hidden",
  "available",
] as const;
export type VehicleState = (typeof VEHICLE_STATES)[number];

const HOLD_STATE: Record<VehicleHold, VehicleState> = {
  WAITING: "waiting",
  GARAGE: "garage",
  TECHNICAL_INSPECTION: "technicalInspection",
  UNAVAILABLE: "unavailable",
  OUT_OF_ORDER: "outOfOrder",
};

export const holdState = (hold: VehicleHold): VehicleState => HOLD_STATE[hold];

/** A running appointment shows as the matching state (AppointmentKind). */
function appointmentState(kind: string): VehicleState {
  if (kind === "TECHNICAL_INSPECTION") return "technicalInspection";
  if (kind === "UNAVAILABLE") return "unavailable";
  return "garage";
}

export function vehicleState(v: {
  /** Shown on the site (Vehicle.active). */
  active: boolean;
  /** Why the agency keeps it in (Vehicle.holdReason); null: in service. */
  hold: VehicleHold | null;
  /** With a customer: picked up and not returned, or its rental is under way (onHire). */
  out: boolean;
  /** Kind of the appointment (garage, inspection…) running now, if any. */
  appointment?: string | null;
  /** Must not go out even in service: open major damage or technical inspection overdue. */
  blocker?: "majorDamage" | "inspectionOverdue" | null;
}): VehicleState {
  if (v.out) return "rented";
  if (v.appointment) return appointmentState(v.appointment);
  if (v.hold) return holdState(v.hold);
  if (v.blocker === "majorDamage") return "outOfOrder";
  if (v.blocker === "inspectionOverdue") return "technicalInspection";
  if (!v.active) return "hidden";
  return "available";
}

/**
 * How pressing the return of a car out now is (D83): past its hour, today, tomorrow (agency days),
 * or later. No return date (courtesy car, D42): later, nothing to expect yet.
 */
export type ReturnUrgency = "late" | "today" | "tomorrow" | "later";

export function returnUrgency(endAt: Date | null, now: Date): ReturnUrgency {
  if (!endAt) return "later";
  if (endAt < now) return "late";
  const { day } = agencyDayAndTime(endAt);
  if (day === agencyDayAndTime(now).day) return "today";
  return day === agencyDayAndTime(new Date(now.getTime() + 86_400_000)).day ? "tomorrow" : "later";
}

/**
 * The fleet tile of the dashboard a car counts in. One rule for the tiles and the vehicles list
 * they open (`?state=atGarage`, `?state=stopped`), so the list shows the cars the tile counted.
 */
export type FleetGroup = "rented" | "atGarage" | "stopped" | "available";

export function fleetGroup(v: {
  /** Out with a customer (picked up, not returned). */
  rented: boolean;
  /** An appointment (garage, inspection…) running now. */
  atGarage: boolean;
  /** Vehicle.inService: false while the agency keeps it in (holdReason). */
  inService: boolean;
  /** Must not go out: open major damage or technical inspection overdue. */
  blocked: boolean;
}): FleetGroup {
  if (v.rented) return "rented";
  if (v.atGarage) return "atGarage";
  if (!v.inService || v.blocked) return "stopped";
  return "available";
}
