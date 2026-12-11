import { describe, expect, it } from "vitest";
import { isFiltered } from "./admin-filters";
import { matchesState, parseAdminVehicleFilter, vehicleFilterHref } from "./admin-vehicle-filter";
import { fleetGroup } from "./vehicle-state";

describe("parseAdminVehicleFilter", () => {
  it("reads every filter", () => {
    const f = parseAdminVehicleFilter({
      q: " clio ",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      state: "rented",
      sort: "priceAsc",
      view: "grid",
    });
    expect(f).toEqual({
      q: "clio",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      state: "rented",
      sort: "priceAsc",
      view: "grid",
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
      sort: "brand",
      view: "details",
    });
  });
});

describe("saved view", () => {
  it("the URL wins over the cookie, the cookie over the default", () => {
    expect(parseAdminVehicleFilter({}, "grid").view).toBe("grid");
    expect(parseAdminVehicleFilter({ view: "details" }, "grid").view).toBe("details");
    expect(parseAdminVehicleFilter({}, "tiles").view).toBe("details");
  });
});

describe("vehicleFilterHref", () => {
  it("keeps the search and changes one filter, defaults left out", () => {
    const f = parseAdminVehicleFilter({ q: "clio", sort: "watch", view: "grid" });
    expect(vehicleFilterHref(f, { state: "available" })).toBe(
      "/admin/vehicles?q=clio&state=available&sort=watch&view=grid",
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
  it("the dashboard tiles' groups: the cars the tile counted, whatever their state", () => {
    expect(parseAdminVehicleFilter({ state: "atGarage" }).state).toBe("atGarage");
    expect(parseAdminVehicleFilter({ state: "stopped" }).state).toBe("stopped");
    const garage = { state: "technicalInspection", alerts: 0, group: "atGarage" as const };
    expect(matchesState("atGarage", garage)).toBe(true);
    expect(matchesState("stopped", garage)).toBe(false);
    expect(matchesState("stopped", { state: "waiting", alerts: 0, group: "stopped" })).toBe(true);
    // Hidden from the site: the tiles do not count it.
    expect(matchesState("stopped", { state: "outOfOrder", alerts: 1, group: null })).toBe(false);
  });
});

describe("fleetGroup", () => {
  const car = { rented: false, atGarage: false, inService: true, blocked: false };
  it("rented wins, then the appointment, then held in or blocked; the rest is available", () => {
    expect(fleetGroup({ ...car, rented: true, atGarage: true, inService: false })).toBe("rented");
    expect(fleetGroup({ ...car, atGarage: true, inService: false })).toBe("atGarage");
    expect(fleetGroup({ ...car, inService: false })).toBe("stopped");
    expect(fleetGroup({ ...car, blocked: true })).toBe("stopped");
    expect(fleetGroup(car)).toBe("available");
  });
});
