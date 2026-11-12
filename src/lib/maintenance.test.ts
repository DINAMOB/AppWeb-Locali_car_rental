import { describe, expect, it } from "vitest";
import { currentMileage, insuranceCovers, maintenanceAlerts, nextServiceKm } from "./maintenance";

const vehicle = {
  technicalInspectionDueOn: null,
  serviceIntervalKm: 10_000,
  lastServiceKm: null,
};
const TODAY = "2026-11-05";

describe("nextServiceKm", () => {
  it("counts a car without servicing from 0 km", () => {
    expect(nextServiceKm(vehicle)).toBe(10_000);
    expect(nextServiceKm({ ...vehicle, lastServiceKm: 20_300 })).toBe(30_300);
  });
});

describe("currentMileage", () => {
  it("keeps the highest known reading", () => {
    expect(currentMileage([1_000, null, 2_500, undefined])).toBe(2_500);
    expect(currentMileage([null])).toBeNull();
  });
});

describe("maintenanceAlerts", () => {
  it("warns from 1 000 km before the servicing, and flags it once passed", () => {
    expect(maintenanceAlerts(vehicle, 8_999, TODAY)).toEqual([]);
    expect(maintenanceAlerts(vehicle, 9_000, TODAY)).toEqual([
      { kind: "service", dueKm: 10_000, currentKm: 9_000, overdue: false },
    ]);
    expect(maintenanceAlerts(vehicle, 10_000, TODAY)[0]).toMatchObject({ overdue: true });
  });
  it("says nothing about servicing without any reading", () => {
    expect(maintenanceAlerts(vehicle, null, TODAY)).toEqual([]);
  });
  it("warns from 30 days before the inspection, overdue only after the day itself", () => {
    const due = (day: string) => ({
      ...vehicle,
      technicalInspectionDueOn: new Date(day + "T00:00:00Z"),
    });
    expect(maintenanceAlerts(due("2026-12-06"), null, TODAY)).toEqual([]);
    expect(maintenanceAlerts(due("2026-12-05"), null, TODAY)).toEqual([
      { kind: "inspection", dueOn: "2026-12-05", overdue: false },
    ]);
    expect(maintenanceAlerts(due(TODAY), null, TODAY)[0]).toMatchObject({ overdue: false });
    expect(maintenanceAlerts(due("2026-11-04"), null, TODAY)[0]).toMatchObject({ overdue: true });
  });
});

describe("insurance", () => {
  const insured = (day: string | null, policy: string | null = "POL-1") => ({
    ...vehicle,
    insuranceExpiresOn: day === null ? null : new Date(day + "T00:00:00Z"),
    insurancePolicyNumber: policy,
  });
  it("asks for a policy that is not filled in", () => {
    const missing = { kind: "insurance", expiresOn: null, overdue: true };
    expect(maintenanceAlerts(insured(null), null, TODAY)).toEqual([missing]);
    expect(maintenanceAlerts(insured("2027-06-30", null), null, TODAY)).toEqual([missing]);
  });
  it("warns from 30 days before the end, overdue once the last day is past", () => {
    expect(maintenanceAlerts(insured("2026-12-06"), null, TODAY)).toEqual([]);
    expect(maintenanceAlerts(insured("2026-12-05"), null, TODAY)).toEqual([
      { kind: "insurance", expiresOn: "2026-12-05", overdue: false },
    ]);
    expect(maintenanceAlerts(insured("2026-11-04"), null, TODAY)[0]).toMatchObject({
      overdue: true,
    });
  });
  it("stays silent for callers that do not load the insurance", () => {
    expect(maintenanceAlerts(vehicle, null, TODAY)).toEqual([]);
  });
  it("covers a rental only up to its last day, return day included", () => {
    const day = new Date("2026-11-20T00:00:00Z");
    expect(insuranceCovers(day, "2026-11-20")).toBe(true);
    expect(insuranceCovers(day, "2026-11-21")).toBe(false);
    expect(insuranceCovers(null, "2030-01-01")).toBe(true);
  });
});
