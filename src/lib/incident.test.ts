import { describe, expect, it } from "vitest";
import { incidentNextStatuses, parseIncidentForm } from "./incident";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

// 2026-12-24 12:00 at the agency (UTC+4).
const now = new Date("2026-12-24T08:00:00Z");
const base = { kind: "ACCIDENT", date: "2026-12-24", time: "11:30", description: " Rear bumper " };

describe("parseIncidentForm", () => {
  it("reads the time at the agency and trims the text", () => {
    const r = parseIncidentForm(form({ ...base, thirdParty: "M. X, AXA, AB-123-CD" }), now);
    expect(r).toEqual({
      ok: true,
      value: {
        kind: "ACCIDENT",
        occurredAt: new Date("2026-12-24T07:30:00Z"),
        place: null,
        description: "Rear bumper",
        thirdParty: "M. X, AXA, AB-123-CD",
        policeReport: null,
        towed: false,
        holdVehicle: false,
      },
    });
  });

  it("drops the fields that do not fit the kind", () => {
    const r = parseIncidentForm(
      form({ ...base, kind: "BREAKDOWN", thirdParty: "x", policeReport: "y", towed: "on" }),
      now,
    );
    expect(r.ok && [r.value.thirdParty, r.value.policeReport, r.value.towed]).toEqual([
      null,
      null,
      true,
    ]);
    const theft = parseIncidentForm(form({ ...base, kind: "THEFT", policeReport: "PV 42" }), now);
    expect(theft.ok && theft.value.policeReport).toBe("PV 42");
  });

  it("refuses an unknown kind, a future date and an empty description", () => {
    expect(parseIncidentForm(form({ ...base, kind: "FIRE" }), now)).toEqual({
      ok: false,
      error: "invalidForm",
    });
    expect(parseIncidentForm(form({ ...base, time: "12:30" }), now)).toEqual({
      ok: false,
      error: "invalidDate",
    });
    expect(parseIncidentForm(form({ ...base, description: "  " }), now)).toEqual({
      ok: false,
      error: "descriptionRequired",
    });
  });

  it("asks to take the car out of service only when ticked", () => {
    const r = parseIncidentForm(form({ ...base, holdVehicle: "on" }), now);
    expect(r.ok && r.value.holdVehicle).toBe(true);
  });
});

describe("incidentNextStatuses", () => {
  it("goes forward, and a closed incident can be reopened", () => {
    expect(incidentNextStatuses("OPEN")).toEqual(["IN_PROGRESS", "CLOSED"]);
    expect(incidentNextStatuses("IN_PROGRESS")).toEqual(["CLOSED"]);
    expect(incidentNextStatuses("CLOSED")).toEqual(["IN_PROGRESS"]);
  });
});
