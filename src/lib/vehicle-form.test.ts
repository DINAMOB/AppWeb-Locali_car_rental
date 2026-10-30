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
        plate: "AB-123-CD",
        category: "CITY",
        fuel: "PETROL",
        transmission: "MANUAL",
        seats: 5,
        dailyRateCents: 3990,
        depositCents: 80000,
        imageUrl: null,
        active: true,
      },
    });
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
    expect(err({ imageUrl: "https://example.com/a.jpg" })).toBe("invalidImage");
    expect(err({ imageUrl: "/vehicles/../secret.jpg" })).toBe("invalidImage");
  });
  it("accepts a local photo", () => {
    const r = parseVehicleForm(form({ ...ok, imageUrl: "/vehicles/clio-2024.webp" }), 2026);
    expect(r.ok && r.value.imageUrl).toBe("/vehicles/clio-2024.webp");
  });
});
