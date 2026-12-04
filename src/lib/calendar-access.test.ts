import { describe, expect, it } from "vitest";
import { readCalendarEmail, readCalendarRole } from "./calendar-access";

describe("readCalendarEmail", () => {
  it("keeps a trimmed, lower-cased address", () => {
    expect(readCalendarEmail(" Marie.Dupont@Gmail.com ")).toBe("marie.dupont@gmail.com");
  });
  it("refuses what is not an email", () => {
    expect(readCalendarEmail("marie")).toBeNull();
    expect(readCalendarEmail("")).toBeNull();
    expect(readCalendarEmail(undefined)).toBeNull();
  });
});

describe("readCalendarRole", () => {
  it("reads writer, anything else is reader", () => {
    expect(readCalendarRole("writer")).toBe("writer");
    expect(readCalendarRole("owner")).toBe("reader");
    expect(readCalendarRole(null)).toBe("reader");
  });
});
