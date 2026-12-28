import { describe, expect, it } from "vitest";
import {
  agencyToday,
  checkInspectable,
  checkReturnMileage,
  parseDamageForm,
  parseReportDamages,
  parseEurosToCents,
  parseInspectionForm,
  parseRepairForm,
} from "./fleet-care";

const form = (fields: Record<string, string | string[]>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
};

describe("parseEurosToCents", () => {
  it("reads French and English notations", () => {
    expect(parseEurosToCents("120")).toBe(12000);
    expect(parseEurosToCents("120,5")).toBe(12050);
    expect(parseEurosToCents("89.90")).toBe(8990);
    expect(parseEurosToCents("1 234,56 €")).toBe(123456);
    expect(parseEurosToCents("0")).toBe(0);
  });
  it("rejects anything else", () => {
    for (const v of ["", "-5", "12,345", "abc", "1.2.3", "12,"])
      expect(parseEurosToCents(v)).toBeNull();
  });
});

describe("parseInspectionForm", () => {
  it("accepts a reading, a fuel level and optional notes", () => {
    expect(
      parseInspectionForm(form({ mileageKm: "45210", fuelEighths: "8", notes: " " }), "RETURN"),
    ).toEqual({
      ok: true,
      value: {
        mileageKm: 45210,
        fuelEighths: 8,
        notes: undefined,
        licenseChecked: false,
        pickupMileageWrong: false,
        repriceEarly: false,
        afterReturn: null,
      },
    });
  });
  it("reads the back-in-service box at return only", () => {
    const at = (kind: "PICKUP" | "RETURN") =>
      parseInspectionForm(form({ mileageKm: "10", fuelEighths: "8", afterReturn: "GARAGE" }), kind);
    const back = at("RETURN");
    const pickup = at("PICKUP");
    expect(back.ok && back.value.afterReturn).toBe("GARAGE");
    expect(pickup.ok && pickup.value.afterReturn).toBeNull();
  });
  it("asks for the mileage at the handover, not at the return", () => {
    expect(parseInspectionForm(form({ mileageKm: "", fuelEighths: "4" }), "PICKUP")).toEqual({
      ok: false,
      error: "invalidMileage",
    });
    const back = parseInspectionForm(form({ mileageKm: " ", fuelEighths: "4" }), "RETURN");
    expect(back.ok && back.value.mileageKm).toBeNull();
  });
  it("rejects an impossible mileage", () => {
    expect(parseInspectionForm(form({ mileageKm: "-1", fuelEighths: "4" }), "RETURN").ok).toBe(
      false,
    );
    expect(parseInspectionForm(form({ mileageKm: "12.5", fuelEighths: "4" }), "RETURN").ok).toBe(
      false,
    );
  });
  it("rejects a fuel level outside 0 to 8", () => {
    expect(parseInspectionForm(form({ mileageKm: "10", fuelEighths: "9" }), "RETURN")).toEqual({
      ok: false,
      error: "invalidForm",
    });
  });
});

describe("parseInspectionForm at handover", () => {
  it("records the licence as seen: checked on the booking before (D32)", () => {
    const checked = parseInspectionForm(form({ mileageKm: "10", fuelEighths: "8" }), "PICKUP");
    expect(checked.ok && checked.value.licenseChecked).toBe(true);
  });
  it("records nothing at return", () => {
    const r = parseInspectionForm(
      form({ mileageKm: "10", fuelEighths: "8", licenseChecked: "on" }),
      "RETURN",
    );
    expect(r.ok && r.value.licenseChecked).toBe(false);
  });
});

describe("parseDamageForm", () => {
  it("needs a location, a description and a known severity", () => {
    expect(
      parseDamageForm(form({ location: "Pare-choc", description: "Rayure", severity: "MINOR" })).ok,
    ).toBe(true);
    expect(parseDamageForm(form({ location: "", description: "x", severity: "MINOR" })).ok).toBe(
      false,
    );
    expect(parseDamageForm(form({ location: "a", description: "x", severity: "HUGE" })).ok).toBe(
      false,
    );
  });
});

describe("parseReportDamages", () => {
  const scratch = { part: "HOOD", markX: 150, markY: 90, description: "Rayure", severity: "MINOR" };
  it("reads the damage noted during a report, none when nothing was sent", () => {
    expect(parseReportDamages(form({}))).toEqual({ ok: true, value: [] });
    const r = parseReportDamages(form({ damages: JSON.stringify([scratch]) }));
    expect(r.ok && r.value).toMatchObject([{ part: "HOOD", markX: 150, markY: 90, location: "" }]);
    const inside = { ...scratch, part: "INTERIOR", markX: null, markY: null };
    expect(parseReportDamages(form({ damages: JSON.stringify([inside]) })).ok).toBe(true);
  });
  it("refuses the whole report on one bad line", () => {
    for (const damages of ["nope", "{}", "[1]", JSON.stringify([scratch, { part: "HOOD" }])]) {
      expect(parseReportDamages(form({ damages }))).toEqual({ ok: false, error: "invalidForm" });
    }
    const many = JSON.stringify(Array.from({ length: 21 }, () => scratch));
    expect(parseReportDamages(form({ damages: many })).ok).toBe(false);
  });
});

describe("parseDamageForm with the plan", () => {
  it("accepts a part without words, keeps the spot clicked", () => {
    const r = parseDamageForm(
      form({ part: "HOOD", markX: "150", markY: "90", description: "Rayure", severity: "MINOR" }),
    );
    expect(r.ok && r.value).toMatchObject({ part: "HOOD", markX: 150, markY: 90, location: "" });
  });
  it("refuses a damage with neither part nor words", () => {
    const r = parseDamageForm(
      form({ part: "", location: " ", description: "x", severity: "MINOR" }),
    );
    expect(r).toEqual({ ok: false, error: "damagePlaceMissing" });
  });
  it("refuses an unknown part or a spot outside the plan", () => {
    expect(parseDamageForm(form({ part: "SPOILER", description: "x", severity: "MINOR" })).ok).toBe(
      false,
    );
    expect(
      parseDamageForm(
        form({ part: "ROOF", markX: "999", markY: "10", description: "x", severity: "MINOR" }),
      ).ok,
    ).toBe(false);
  });
  it("drops a half spot and a spot on the interior", () => {
    const half = parseDamageForm(
      form({ part: "ROOF", markX: "10", description: "x", severity: "MINOR" }),
    );
    expect(half.ok && [half.value.markX, half.value.markY]).toEqual([null, null]);
    const inside = parseDamageForm(
      form({ part: "INTERIOR", markX: "10", markY: "10", description: "x", severity: "MINOR" }),
    );
    expect(inside.ok && inside.value.markX).toBe(null);
  });
});

describe("parseRepairForm", () => {
  const id = "0b9a3f4e-2c1d-4e5f-8a7b-6c5d4e3f2a1b";
  it("reads the day in agency time, cost and fixed damage", () => {
    const r = parseRepairForm(
      form({
        performedOn: "2026-10-20",
        description: "Carrosserie",
        cost: "350,00",
        damageIds: [id],
      }),
    );
    expect(r).toEqual({
      ok: true,
      value: {
        performedAt: new Date("2026-10-20T08:00:00Z"), // noon in Réunion (UTC+4)
        description: "Carrosserie",
        garage: undefined,
        costCents: 35000,
        mileageKm: undefined,
        damageIds: [id],
      },
    });
  });
  it("rejects a bad cost, date or damage id", () => {
    const ok = { performedOn: "2026-10-20", description: "x" };
    expect(parseRepairForm(form({ ...ok, cost: "beaucoup" }))).toEqual({
      ok: false,
      error: "invalidCost",
    });
    expect(parseRepairForm(form({ ...ok, performedOn: "20/10/2026" })).ok).toBe(false);
    expect(parseRepairForm(form({ ...ok, damageIds: ["1; drop table"] })).ok).toBe(false);
  });
});

describe("checkInspectable", () => {
  it("allows the handover report on a confirmed booking", () => {
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: true,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [],
        },
        "PICKUP",
      ),
    ).toBeNull();
  });
  it("needs the handover report before the return one", () => {
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: true,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [],
        },
        "RETURN",
      ),
    ).toBe("pickupMissing");
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: true,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [{ kind: "PICKUP" }],
        },
        "RETURN",
      ),
    ).toBeNull();
  });
  it("refuses a second report of the same kind and unconfirmed bookings", () => {
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: true,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [{ kind: "PICKUP" }],
        },
        "PICKUP",
      ),
    ).toBe("alreadyDone");
    expect(
      checkInspectable(
        {
          status: "PENDING",
          licenseVerified: true,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [],
        },
        "PICKUP",
      ),
    ).toBe("notInspectable");
  });
});

describe("checkInspectable licence rule", () => {
  it("refuses the handover while the licence is not verified, not the return", () => {
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: false,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [],
        },
        "PICKUP",
      ),
    ).toBe("licenseNotVerified");
    expect(
      checkInspectable(
        {
          status: "CONFIRMED",
          licenseVerified: false,
          depositSecured: true,
          paid: true,
          extensionsPaid: true,
          vehicleInService: true,
          inspectionValid: true,
          inspections: [{ kind: "PICKUP" }],
        },
        "RETURN",
      ),
    ).toBeNull();
  });
});

describe("agencyToday", () => {
  it("switches day at midnight Réunion time, not UTC", () => {
    expect(agencyToday(new Date("2026-10-20T19:59:00Z"))).toBe("2026-10-20");
    expect(agencyToday(new Date("2026-10-20T20:00:00Z"))).toBe("2026-10-21");
  });
});

describe("checkReturnMileage", () => {
  it("refuses an odometer going backwards", () => {
    expect(checkReturnMileage(45000, 45320)).toBeNull();
    expect(checkReturnMileage(45000, 45000)).toBeNull();
    expect(checkReturnMileage(45000, 44999)).toBe("mileageBelowPickup");
    expect(checkReturnMileage(45000, null)).toBeNull();
  });
  it("goes on when staff confirms the handover reading was wrong", () => {
    expect(checkReturnMileage(280000, 28080, true)).toBeNull();
  });
});

describe("checkInspectable deposit and payment", () => {
  const ready = {
    status: "CONFIRMED",
    licenseVerified: true,
    depositSecured: true,
    paid: true,
    extensionsPaid: true,
    vehicleInService: true,
    inspectionValid: true,
    inspections: [],
  };
  it("hands the keys over only with the deposit secured and the full amount paid", () => {
    expect(checkInspectable(ready, "PICKUP")).toBeNull();
    expect(checkInspectable({ ...ready, depositSecured: false }, "PICKUP")).toBe("depositMissing");
    expect(checkInspectable({ ...ready, paid: false }, "PICKUP")).toBe("paymentMissing");
  });
});

describe("checkInspectable extension", () => {
  it("closes the rental only once an extension decided after collection is paid", () => {
    const out = {
      status: "CONFIRMED",
      licenseVerified: true,
      depositSecured: true,
      paid: true,
      extensionsPaid: false,
      vehicleInService: true,
      inspectionValid: true,
      inspections: [{ kind: "PICKUP" as const }],
    };
    expect(checkInspectable(out, "RETURN")).toBe("extensionUnpaid");
    expect(checkInspectable({ ...out, extensionsPaid: true }, "RETURN")).toBeNull();
  });
});

describe("checkInspectable service", () => {
  it("hands the keys over only once the car is back in service", () => {
    const ready = {
      status: "CONFIRMED",
      licenseVerified: true,
      depositSecured: true,
      paid: true,
      extensionsPaid: true,
      vehicleInService: false,
      inspectionValid: true,
      inspections: [],
    };
    expect(checkInspectable(ready, "PICKUP")).toBe("vehicleNotReady");
    expect(checkInspectable({ ...ready, vehicleInService: true }, "PICKUP")).toBeNull();
  });
  it("keeps the keys while a major damage is open or the previous rental is still out", () => {
    const ready = {
      status: "CONFIRMED",
      licenseVerified: true,
      depositSecured: true,
      paid: true,
      extensionsPaid: true,
      vehicleInService: true,
      inspectionValid: true,
      inspections: [],
    };
    expect(checkInspectable({ ...ready, majorDamage: true }, "PICKUP")).toBe("vehicleDamaged");
    expect(checkInspectable({ ...ready, vehicleOut: true }, "PICKUP")).toBe("vehicleStillOut");
    // The return of a car already out is never stopped by them.
    const out = {
      ...ready,
      majorDamage: true,
      vehicleOut: true,
      inspections: [{ kind: "PICKUP" as const }],
    };
    expect(checkInspectable(out, "RETURN")).toBeNull();
  });
});

describe("checkInspectable technical inspection", () => {
  it("keeps the keys while the inspection runs out before the return", () => {
    const ready = {
      status: "CONFIRMED",
      licenseVerified: true,
      depositSecured: true,
      paid: true,
      extensionsPaid: true,
      vehicleInService: true,
      inspectionValid: false,
      inspections: [],
    };
    expect(checkInspectable(ready, "PICKUP")).toBe("inspectionExpired");
    expect(checkInspectable({ ...ready, inspectionValid: true }, "PICKUP")).toBeNull();
  });
});
