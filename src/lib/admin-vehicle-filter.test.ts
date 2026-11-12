import { describe, expect, it } from "vitest";
import { isFiltered } from "./admin-filters";
import { parseAdminVehicleFilter } from "./admin-vehicle-filter";

describe("parseAdminVehicleFilter", () => {
  it("reads every filter", () => {
    const f = parseAdminVehicleFilter({
      q: " clio ",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      status: "inactive",
      damaged: "1",
    });
    expect(f).toEqual({
      q: "clio",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      status: "inactive",
      damaged: true,
    });
    expect(isFiltered(f)).toBe(true);
  });
  it("ignores unknown or repeated values", () => {
    const f = parseAdminVehicleFilter({ category: "TRUCK", status: "sold", q: ["a", "b"] });
    expect(f).toEqual({
      q: undefined,
      category: undefined,
      fuel: undefined,
      transmission: undefined,
      status: "all",
      damaged: false,
    });
    expect(isFiltered(f)).toBe(false);
  });
});
