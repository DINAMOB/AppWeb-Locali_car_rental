// What a vehicle is doing now, for the back office badges. Pure: tests. Order matters: a car
// out with a customer is "rented" even when hidden from the site meanwhile.

export const VEHICLE_STATES = [
  "rented",
  "atGarage",
  "outOfService",
  "hidden",
  "available",
] as const;
export type VehicleState = (typeof VEHICLE_STATES)[number];

export function vehicleState(v: {
  /** Shown on the site (Vehicle.active). */
  active: boolean;
  /** Back from a rental and not put back in service by the agency yet (Vehicle.inService). */
  inService: boolean;
  /** A CONFIRMED booking picked up and not returned yet (departure inspection, no return one). */
  out: boolean;
  /** An appointment (garage, inspection…) running now. */
  atGarage?: boolean;
}): VehicleState {
  if (v.out) return "rented";
  if (v.atGarage) return "atGarage";
  if (!v.inService) return "outOfService";
  if (!v.active) return "hidden";
  return "available";
}
