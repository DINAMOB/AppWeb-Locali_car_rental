import { describe, expect, it } from "vitest";
import {
  purgeConfirmed,
  userPurgeRefusal,
  vehiclePurgeRefusal,
  bookingPurgeRefusal,
} from "./test-data";

describe("userPurgeRefusal", () => {
  it("purges only a customer marked as test data", () => {
    expect(userPurgeRefusal({ role: "CLIENT", isTestData: true })).toBeNull();
    expect(userPurgeRefusal({ role: "CLIENT", isTestData: false })).toBe("notTestData");
    expect(userPurgeRefusal(null)).toBe("unknown");
  });
  it("never purges a staff account, even marked", () => {
    for (const role of ["ADMIN", "OWNER", "DEVELOPER"])
      expect(userPurgeRefusal({ role, isTestData: true })).toBe("staff");
  });
});

describe("vehiclePurgeRefusal", () => {
  it("purges only a marked car without real customers' bookings", () => {
    expect(vehiclePurgeRefusal({ isTestData: true }, 0)).toBeNull();
    expect(vehiclePurgeRefusal({ isTestData: false }, 0)).toBe("notTestData");
    expect(vehiclePurgeRefusal({ isTestData: true }, 2)).toBe("realBookings");
    expect(vehiclePurgeRefusal(null, 0)).toBe("unknown");
  });
});

describe("purgeConfirmed", () => {
  it("ignores case, spaces and dashes", () => {
    expect(purgeConfirmed("ab 123 cd", "AB-123-CD")).toBe(true);
    expect(purgeConfirmed(" jean  dupont ", "Jean Dupont")).toBe(true);
  });
  it("refuses another value or nothing", () => {
    expect(purgeConfirmed("AB-123-CE", "AB-123-CD")).toBe(false);
    expect(purgeConfirmed("", "")).toBe(false);
    expect(purgeConfirmed("Jean", "Jean Dupont")).toBe(false);
  });
});

describe("bookingPurgeRefusal", () => {
  it("purges a marked booking, whoever its customer and car", () => {
    expect(bookingPurgeRefusal({ isTestData: true })).toBeNull();
  });
  it("never an unmarked or missing one", () => {
    expect(bookingPurgeRefusal({ isTestData: false })).toBe("notTestData");
    expect(bookingPurgeRefusal(null)).toBe("unknown");
  });
});
