import { describe, expect, it } from "vitest";
import { normalizePlate, parseVehicleForm } from "./vehicle-form";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};

const ok = {
  brand: "Renault",
  model: "Clio",
  year: "2024",
  plate: "ab 123 cd",
  category: "CITY",
  fuel: "PETROL",
  transmission: "MANUAL",
  seats: "5",
  dailyRate: "39,90",
  deposit: "800",
  imageUrl: "",
  active: "on",
};

describe("normalizePlate", () => {
  it("formats French SIV plates", () => {
    expect(normalizePlate("ab123cd")).toBe("AB-123-CD");
    expect(normalizePlate(" Ab-123 cD ")).toBe("AB-123-CD");
  });
  it("keeps other short plates compact, rejects the rest", () => {
    expect(normalizePlate("1234 ab 974")).toBe("1234AB974");
    expect(normalizePlate("A")).toBeNull();
    expect(normalizePlate("AB-12/CD")).toBeNull();
  });
});

describe("parseVehicleForm", () => {
  it("reads a complete form, amounts in cents", () => {
    const r = parseVehicleForm(form(ok), 2026);
    expect(r).toEqual({
      ok: true,
      value: {
        brand: "Renault",
        model: "Clio",
        year: 2024,
        showYear: false,
        plate: "AB-123-CD",
        category: "CITY",
        fuel: "PETROL",
        transmission: "MANUAL",
        seats: 5,
        dailyRateCents: 3990,
        depositCents: 80000,
        youngDriverDepositCents: null,
        imageUrl: null,
        active: true,
        technicalInspectionDueOn: null,
        serviceIntervalKm: 10_000,
        lastServiceKm: null,
        insurerName: null,
        insurancePolicyNumber: null,
        insuranceExcessCents: null,
      },
    });
  });
  it("reads the maintenance fields", () => {
    const r = parseVehicleForm(
      form({
        ...ok,
        technicalInspectionDueOn: "2027-03-15",
        serviceIntervalKm: "15000",
        lastServiceKm: "20300",
      }),
      2026,
    );
    expect(r.ok && r.value).toMatchObject({
      technicalInspectionDueOn: new Date("2027-03-15T00:00:00Z"),
      serviceIntervalKm: 15_000,
      lastServiceKm: 20_300,
    });
  });
  it("refuses wrong maintenance values", () => {
    const error = (over: Record<string, string>) => {
      const r = parseVehicleForm(form({ ...ok, ...over }), 2026);
      return r.ok ? null : r.error;
    };
    expect(error({ technicalInspectionDueOn: "2027-02-31" })).toBe("invalidInspectionDate");
    expect(error({ serviceIntervalKm: "10" })).toBe("invalidServiceInterval");
    expect(error({ lastServiceKm: "-1" })).toBe("invalidServiceKm");
  });
  it("reads the insurance fields, all optional", () => {
    const r = parseVehicleForm(
      form({
        ...ok,
        insurerName: " Assureur Réunion ",
        insurancePolicyNumber: "FLT-2026-42",
        insuranceExcess: "1 000,00",
      }),
      2026,
    );
    expect(r.ok && r.value).toMatchObject({
      insurerName: "Assureur Réunion",
      insurancePolicyNumber: "FLT-2026-42",
      insuranceExcessCents: 100_000,
    });
  });
  it("refuses wrong insurance values", () => {
    const error = (over: Record<string, string>) => {
      const r = parseVehicleForm(form({ ...ok, ...over }), 2026);
      return r.ok ? null : r.error;
    };
    expect(error({ insuranceExcess: "abc" })).toBe("invalidExcess");
    expect(error({ insurancePolicyNumber: "X".repeat(41) })).toBe("invalidInsurance");
  });
  it("takes a young driver deposit only if higher than the normal one", () => {
    const parse = (youngDriverDeposit: string) =>
      parseVehicleForm(form({ ...ok, youngDriverDeposit }), 2026);
    const r = parse("1200");
    expect(r.ok && r.value.youngDriverDepositCents).toBe(120_000);
    expect(parse("500")).toEqual({ ok: false, error: "invalidYoungDeposit" });
  });
  it("reads an unticked box as inactive", () => {
    const fd = form(ok);
    fd.delete("active");
    const r = parseVehicleForm(fd, 2026);
    expect(r.ok && r.value.active).toBe(false);
  });
  it("names the faulty field", () => {
    const err = (fields: Partial<typeof ok>) => {
      const r = parseVehicleForm(form({ ...ok, ...fields }), 2026);
      return r.ok ? null : r.error;
    };
    expect(err({ brand: " " })).toBe("invalidForm");
    expect(err({ category: "TRUCK" })).toBe("invalidForm");
    expect(err({ year: "2028" })).toBe("invalidYear");
    expect(err({ year: "1980" })).toBe("invalidYear");
    expect(err({ plate: "?" })).toBe("invalidPlate");
    expect(err({ seats: "0" })).toBe("invalidSeats");
    expect(err({ dailyRate: "0" })).toBe("invalidRate");
    expect(err({ dailyRate: "-5" })).toBe("invalidRate");
    expect(err({ deposit: "abc" })).toBe("invalidDeposit");
    // Past the bounds (and a 32-bit Int column): refused, never a database error.
    expect(err({ dailyRate: "30000000" })).toBe("invalidRate");
    expect(err({ dailyRate: "10001" })).toBe("invalidRate");
    expect(err({ deposit: "30000000" })).toBe("invalidDeposit");
    const extra = (name: string) => {
      const r = parseVehicleForm(form({ ...ok, [name]: "30000000" }), 2026);
      return r.ok ? null : r.error;
    };
    expect(extra("youngDriverDeposit")).toBe("invalidYoungDeposit");
    expect(extra("insuranceExcess")).toBe("invalidExcess");
    expect(err({ imageUrl: "https://example.com/a.jpg" })).toBe("invalidImage");
    expect(err({ imageUrl: "/vehicles/../secret.jpg" })).toBe("invalidImage");
    expect(err({ imageUrl: "/api/vehicle-photos/../../photos/secret.jpg" })).toBe("invalidImage");
    expect(err({ imageUrl: "/api/photos/00000000-0000-4000-8000-000000000001" })).toBe(
      "invalidImage",
    );
  });
  it("accepts a local photo", () => {
    const r = parseVehicleForm(form({ ...ok, imageUrl: "/vehicles/clio-2024.webp" }), 2026);
    expect(r.ok && r.value.imageUrl).toBe("/vehicles/clio-2024.webp");
    const uploaded = "/api/vehicle-photos/00000000-0000-4000-8000-000000000001.jpg";
    const u = parseVehicleForm(form({ ...ok, imageUrl: uploaded }), 2026);
    expect(u.ok && u.value.imageUrl).toBe(uploaded);
  });
});
