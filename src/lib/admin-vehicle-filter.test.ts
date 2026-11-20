import { describe, expect, it } from "vitest";
import { isFiltered } from "./admin-filters";
import { matchesState, parseAdminVehicleFilter, vehicleFilterHref } from "./admin-vehicle-filter";

describe("parseAdminVehicleFilter", () => {
  it("reads every filter", () => {
    const f = parseAdminVehicleFilter({
      q: " clio ",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      state: "rented",
      sort: "priceAsc",
    });
    expect(f).toEqual({
      q: "clio",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      state: "rented",
      sort: "priceAsc",
    });
    expect(isFiltered(f)).toBe(true);
  });
  it("ignores unknown or repeated values", () => {
    const f = parseAdminVehicleFilter({ category: "TRUCK", state: "sold", q: ["a", "b"] });
    expect(f).toEqual({
      q: undefined,
      category: undefined,
      fuel: undefined,
      transmission: undefined,
      state: "all",
      sort: "watch",
    });
  });
});

describe("vehicleFilterHref", () => {
  it("keeps the search and changes one filter, defaults left out", () => {
    const f = parseAdminVehicleFilter({ q: "clio", sort: "brand" });
    expect(vehicleFilterHref(f, { state: "available" })).toBe(
      "/admin/vehicles?q=clio&state=available&sort=brand",
    );
    expect(vehicleFilterHref(parseAdminVehicleFilter({}))).toBe("/admin/vehicles");
  });
});

describe("matchesState", () => {
  it("all, a state, or watch = any alert", () => {
    expect(matchesState("all", { state: "rented", alerts: 0 })).toBe(true);
    expect(matchesState("rented", { state: "rented", alerts: 0 })).toBe(true);
    expect(matchesState("available", { state: "rented", alerts: 0 })).toBe(false);
    expect(matchesState("watch", { state: "available", alerts: 2 })).toBe(true);
    expect(matchesState("watch", { state: "available", alerts: 0 })).toBe(false);
  });
});
