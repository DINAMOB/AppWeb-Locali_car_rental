import { describe, expect, it } from "vitest";
import { vehicleState } from "./vehicle-state";

describe("vehicleState", () => {
  it("a car out with a customer is rented, whatever its other flags", () => {
    expect(vehicleState({ active: false, inService: false, out: true })).toBe("rented");
  });
  it("at the garage now comes after rented", () => {
    expect(vehicleState({ active: true, inService: false, out: false, atGarage: true })).toBe(
      "atGarage",
    );
  });
  it("back and not checked yet: out of service", () => {
    expect(vehicleState({ active: true, inService: false, out: false })).toBe("outOfService");
  });
  it("hidden from the site, else available", () => {
    expect(vehicleState({ active: false, inService: true, out: false })).toBe("hidden");
    expect(vehicleState({ active: true, inService: true, out: false })).toBe("available");
  });
});
