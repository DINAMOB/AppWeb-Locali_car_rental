import { describe, expect, it } from "vitest";
import { auditPageHref, auditTargetHref, changedFields, parseAuditFilter } from "./audit";

const ID = "0b9b3c0e-8f1a-4c7e-9a7d-2f1e5c6b7a80";

describe("changedFields", () => {
  it("lists only the fields whose value differs, never the values", () => {
    const before = { brand: "Renault", model: "Clio", seats: 5, imageUrl: null, active: true };
    const next = {
      brand: "Renault",
      model: "Clio V",
      seats: 5,
      imageUrl: "/vehicles/a.jpg",
      active: false,
    };
    expect(changedFields(before, next)).toEqual(["model", "imageUrl", "active"]);
  });

  it("compares dates by instant and ignores keys absent from the new values", () => {
    const before = { at: new Date("2026-10-01T00:00:00Z"), extra: 1 };
    expect(changedFields(before, { at: new Date("2026-10-01T00:00:00Z") })).toEqual([]);
    expect(changedFields(before, { at: new Date("2026-10-02T00:00:00Z") })).toEqual(["at"]);
  });

  it("nothing changed: empty list", () => {
    expect(changedFields({ a: 1, b: "x" }, { a: 1, b: "x" })).toEqual([]);
  });
});

describe("parseAuditFilter", () => {
  it("reads agency days, both included", () => {
    const { filter } = parseAuditFilter({ from: "2026-10-01", to: "2026-10-31" });
    // La Réunion is UTC+4: agency midnight is 20:00 UTC the day before.
    expect(filter.from?.toISOString()).toBe("2026-09-30T20:00:00.000Z");
    expect(filter.to?.toISOString()).toBe("2026-10-31T20:00:00.000Z");
  });

  it("keeps known actions and uuids, ignores the rest", () => {
    expect(parseAuditFilter({ action: "user.role", actor: ID, cursor: ID }).filter).toEqual({
      from: undefined,
      to: undefined,
      action: "user.role",
      actorId: ID,
      cursor: ID,
    });
    expect(
      parseAuditFilter({ action: "drop table", actor: "1", cursor: "x", from: "31/10/2026" })
        .filter,
    ).toEqual({
      from: undefined,
      to: undefined,
      action: undefined,
      actorId: undefined,
      cursor: undefined,
    });
  });

  it("ignores repeated parameters and echoes raw values for the form", () => {
    const { filter, values } = parseAuditFilter({
      action: ["user.role", "booking.cancel"],
      from: " 2026-10-01 ",
    });
    expect(filter.action).toBeUndefined();
    expect(values).toEqual({ from: "2026-10-01", to: "", action: "", actor: "" });
  });
});

describe("auditPageHref", () => {
  it("keeps the filters, adds the cursor when given", () => {
    const values = { from: "2026-10-01", to: "", action: "user.role", actor: "" };
    expect(auditPageHref(values, ID)).toBe(
      `/admin/audit?from=2026-10-01&action=user.role&cursor=${ID}`,
    );
    expect(auditPageHref(values)).toBe("/admin/audit?from=2026-10-01&action=user.role");
    expect(auditPageHref({ from: "", to: "", action: "", actor: "" })).toBe("/admin/audit");
  });
});

describe("auditTargetHref", () => {
  it("links to the back office page of the target when there is one", () => {
    expect(auditTargetHref("booking", ID)).toBe(`/admin/bookings/${ID}`);
    expect(auditTargetHref("vehicle", ID)).toBe(`/admin/vehicles/${ID}`);
    expect(auditTargetHref("invoice", ID)).toBe(`/admin/invoices/${ID}`);
    expect(auditTargetHref("user", ID)).toBe(`/admin/users/${ID}`);
    expect(auditTargetHref("licenses", null)).toBeNull();
    expect(auditTargetHref("booking", null)).toBeNull();
  });
});
