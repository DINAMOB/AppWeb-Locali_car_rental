// Search of the back office vehicle list (shared helpers in ./admin-filters). Pure: tests.

import { one, pick, searchText, type Query } from "./admin-filters";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "./rental-search";
import type { FuelType, Transmission, VehicleCategory } from "./rental-search";
import type { FleetGroup } from "./vehicle-state";

/**
 * Quick filters by what the car is doing (vehicleState) or needs: the agency's questions
 * ("which ones can go out?", "which ones are out?", "what needs a look?").
 */
export const VEHICLE_STATE_FILTERS = [
  "all",
  "available",
  "rented",
  "waiting",
  "garage",
  "technicalInspection",
  "unavailable",
  "outOfOrder",
  "hidden",
  "watch",
] as const;
/**
 * The dashboard tiles that group several states (fleetGroup): reached from a tile, shown as a
 * quick filter only while selected, so the bar keeps its states.
 */
export const VEHICLE_GROUP_FILTERS = ["atGarage", "stopped"] as const;
export type VehicleStateFilter =
  (typeof VEHICLE_STATE_FILTERS)[number] | (typeof VEHICLE_GROUP_FILTERS)[number];
const ALL_STATE_FILTERS = [...VEHICLE_STATE_FILTERS, ...VEHICLE_GROUP_FILTERS] as const;

/** brand: alphabetical, then plate for two alike cars (the default). watch: blocking problems first. */
export const VEHICLE_SORTS = ["brand", "watch", "priceAsc", "priceDesc"] as const;
export type VehicleSort = (typeof VEHICLE_SORTS)[number];

/** How the list is laid out (owner request, like a file explorer): a table, or cards with the photo. */
export const VEHICLE_VIEWS = ["details", "grid"] as const;
export type VehicleView = (typeof VEHICLE_VIEWS)[number];
/**
 * Cookie that remembers the chosen view across visits. Written by the switch (vehicle-view-switch.tsx),
 * read by the list when the URL does not say. Here: a "use client" module export is not a string on the server.
 */
export const VEHICLE_VIEW_COOKIE = "locali-vehicle-view";

export type AdminVehicleFilter = {
  /** Free text matched on brand, model and plate. */
  q?: string;
  category?: VehicleCategory;
  fuel?: FuelType;
  transmission?: Transmission;
  state: VehicleStateFilter;
  sort: VehicleSort;
  view: VehicleView;
};

/** `savedView`: the cookie, used when the URL has no view. */
export function parseAdminVehicleFilter(query: Query, savedView?: string): AdminVehicleFilter {
  return {
    q: searchText(query),
    category: pick(VEHICLE_CATEGORIES, one(query, "category")),
    fuel: pick(FUEL_TYPES, one(query, "fuel")),
    transmission: pick(TRANSMISSIONS, one(query, "transmission")),
    state: pick(ALL_STATE_FILTERS, one(query, "state")) ?? "all",
    sort: pick(VEHICLE_SORTS, one(query, "sort")) ?? "brand",
    view:
      pick(VEHICLE_VIEWS, one(query, "view")) ?? pick(VEHICLE_VIEWS, savedView ?? "") ?? "details",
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
  if (f.sort !== "brand") params.set("sort", f.sort);
  if (f.view !== "details") params.set("view", f.view);
  const qs = params.toString();
  return qs ? `/admin/vehicles?${qs}` : "/admin/vehicles";
}

/**
 * Whether a row matches the quick filter. `watch`: at least one alert pill. `group`: its dashboard
 * tile (fleetGroup), null for a car the tiles do not count (hidden from the site).
 */
export function matchesState(
  filter: VehicleStateFilter,
  row: { state: string; alerts: number; group?: FleetGroup | null },
): boolean {
  if (filter === "all") return true;
  if (filter === "watch") return row.alerts > 0;
  if (filter === "atGarage" || filter === "stopped") return row.group === filter;
  return row.state === filter;
}
