// Search of the back office vehicle list (shared helpers in ./admin-filters). Pure: tests.

import { one, pick, searchText, type Query } from "./admin-filters";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "./rental-search";
import type { FuelType, Transmission, VehicleCategory } from "./rental-search";

/**
 * Quick filters by what the car is doing (vehicleState) or needs: the agency's questions
 * ("which ones can go out?", "which ones are out?", "what needs a look?").
 */
export const VEHICLE_STATE_FILTERS = [
  "all",
  "available",
  "rented",
  "atGarage",
  "outOfService",
  "hidden",
  "watch",
] as const;
export type VehicleStateFilter = (typeof VEHICLE_STATE_FILTERS)[number];

/** watch: blocking problems first, then those to plan (the default). */
export const VEHICLE_SORTS = ["watch", "brand", "priceAsc", "priceDesc"] as const;
export type VehicleSort = (typeof VEHICLE_SORTS)[number];

export type AdminVehicleFilter = {
  /** Free text matched on brand, model and plate. */
  q?: string;
  category?: VehicleCategory;
  fuel?: FuelType;
  transmission?: Transmission;
  state: VehicleStateFilter;
  sort: VehicleSort;
};

export function parseAdminVehicleFilter(query: Query): AdminVehicleFilter {
  return {
    q: searchText(query),
    category: pick(VEHICLE_CATEGORIES, one(query, "category")),
    fuel: pick(FUEL_TYPES, one(query, "fuel")),
    transmission: pick(TRANSMISSIONS, one(query, "transmission")),
    state: pick(VEHICLE_STATE_FILTERS, one(query, "state")) ?? "all",
    sort: pick(VEHICLE_SORTS, one(query, "sort")) ?? "watch",
  };
}

/** The list URL with `patch` applied; defaults are left out so links stay short. */
export function vehicleFilterHref(
  filter: AdminVehicleFilter,
  patch: Partial<AdminVehicleFilter> = {},
): string {
  const f = { ...filter, ...patch };
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.category) params.set("category", f.category);
  if (f.fuel) params.set("fuel", f.fuel);
  if (f.transmission) params.set("transmission", f.transmission);
  if (f.state !== "all") params.set("state", f.state);
  if (f.sort !== "watch") params.set("sort", f.sort);
  const qs = params.toString();
  return qs ? `/admin/vehicles?${qs}` : "/admin/vehicles";
}

/** Whether a row matches the quick filter. `watch`: at least one alert pill. */
export function matchesState(
  filter: VehicleStateFilter,
  row: { state: string; alerts: number },
): boolean {
  if (filter === "all") return true;
  if (filter === "watch") return row.alerts > 0;
  return row.state === filter;
}
