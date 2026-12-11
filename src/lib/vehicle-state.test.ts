import { describe, expect, it } from "vitest";
import { vehicleState } from "./vehicle-state";

describe("vehicleState", () => {
  it("says rented while the car is out, whatever else", () => {
    expect(vehicleState({ active: false, hold: "OUT_OF_ORDER", out: true })).toBe("rented");
  });
  it("shows a running appointment by its kind", () => {
    expect(vehicleState({ active: true, hold: null, out: false, appointment: "REPAIR" })).toBe(
      "garage",
    );
    expect(
      vehicleState({ active: true, hold: null, out: false, appointment: "TECHNICAL_INSPECTION" }),
    ).toBe("technicalInspection");
    expect(
      vehicleState({ active: true, hold: "WAITING", out: false, appointment: "UNAVAILABLE" }),
    ).toBe("unavailable");
  });
  it("shows the reason chosen by the agency", () => {
    expect(vehicleState({ active: true, hold: "WAITING", out: false })).toBe("waiting");
    expect(vehicleState({ active: true, hold: "GARAGE", out: false })).toBe("garage");
    expect(vehicleState({ active: true, hold: "TECHNICAL_INSPECTION", out: false })).toBe(
      "technicalInspection",
    );
    expect(vehicleState({ active: true, hold: "UNAVAILABLE", out: false })).toBe("unavailable");
    expect(vehicleState({ active: false, hold: "OUT_OF_ORDER", out: false })).toBe("outOfOrder");
  });
  it("keeps a car in service but blocked from going out", () => {
    expect(vehicleState({ active: true, hold: null, out: false, blocker: "majorDamage" })).toBe(
      "outOfOrder",
    );
    expect(
      vehicleState({ active: true, hold: null, out: false, blocker: "inspectionOverdue" }),
    ).toBe("technicalInspection");
  });
  it("tells hidden cars from available ones", () => {
    expect(vehicleState({ active: false, hold: null, out: false })).toBe("hidden");
    expect(vehicleState({ active: true, hold: null, out: false })).toBe("available");
  });
});
