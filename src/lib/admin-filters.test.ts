import { describe, expect, it } from "vitest";
import {
  dayRange,
  isFiltered,
  parseBookingFilter,
  parseInvoiceFilter,
  parseUserFilter,
  platePattern,
} from "./admin-filters";

describe("platePattern", () => {
  it("writes a plate the stored way, even partial", () => {
    expect(platePattern("ga 123")).toBe("GA-123");
    expect(platePattern("GA123AA")).toBe("GA-123-AA");
    expect(platePattern("ga-123-a")).toBe("GA-123-A");
    expect(platePattern("ga")).toBe("GA");
  });
  it("keeps other plates compact, refuses non-plate text", () => {
    expect(platePattern("1234 ab 974")).toBe("1234AB974");
    expect(platePattern("Clio Renault")).toBeNull();
    expect(platePattern("a")).toBeNull();
  });
});

describe("dayRange", () => {
  it("covers whole agency days, the last one included", () => {
    expect(dayRange({ from: "2026-10-01", to: "2026-10-31" })).toEqual({
      from: new Date("2026-09-30T20:00:00Z"),
      to: new Date("2026-10-31T20:00:00Z"),
    });
    expect(dayRange({ from: "31/10/2026" })).toEqual({ from: undefined, to: undefined });
  });
});

describe("list filters", () => {
  it("reads known values and ignores the rest", () => {
    expect(parseBookingFilter({ q: " LOC-AB ", status: "PENDING" })).toMatchObject({
      q: "LOC-AB",
      status: "PENDING",
    });
    expect(parseBookingFilter({ status: "LOST" }).status).toBeUndefined();
    expect(parseUserFilter({ role: "ADMIN", q: ["a", "b"] })).toEqual({
      q: undefined,
      role: "ADMIN",
    });
    expect(parseInvoiceFilter({ kind: "CREDIT_NOTE" }).kind).toBe("CREDIT_NOTE");
  });
  it("tells whether anything is filtered", () => {
    expect(isFiltered(parseUserFilter({}))).toBe(false);
    expect(isFiltered(parseUserFilter({ role: "CLIENT" }))).toBe(true);
    expect(isFiltered({ status: "all", damaged: false })).toBe(false);
  });
});
