// Filters of the back office vehicle list (shared helpers in ./admin-filters).

import { one, pick, searchText, type Query } from "./admin-filters";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "./rental-search";
import type { FuelType, Transmission, VehicleCategory } from "./rental-search";

export const VEHICLE_STATUSES = ["all", "active", "inactive"] as const;
export type VehicleStatusFilter = (typeof VEHICLE_STATUSES)[number];

export type AdminVehicleFilter = {
  /** Free text matched on brand, model and plate. */
  q?: string;
  category?: VehicleCategory;
  fuel?: FuelType;
  transmission?: Transmission;
  status: VehicleStatusFilter;
  /** Only vehicles with open damage. */
  damaged: boolean;
};

export function parseAdminVehicleFilter(query: Query): AdminVehicleFilter {
  return {
    q: searchText(query),
    category: pick(VEHICLE_CATEGORIES, one(query, "category")),
    fuel: pick(FUEL_TYPES, one(query, "fuel")),
    transmission: pick(TRANSMISSIONS, one(query, "transmission")),
    status: pick(VEHICLE_STATUSES, one(query, "status")) ?? "all",
    damaged: one(query, "damaged") === "1",
  };
}
