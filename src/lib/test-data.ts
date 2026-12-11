// Test data purge (D48): rules shared by /developer and src/server/test-data.ts. Pure.
// Only a customer account or a car the developer has marked as test data can be purged
// completely; real ones keep their invoices and contracts for the legal retention period.

export type TestDataKind = "user" | "vehicle" | "booking";

export type PurgeRefusal =
  | "unknown"
  | "notTestData"
  | "staff"
  /** A test car rented by customers who are not marked as test data. */
  | "realBookings";

/** Why this account cannot be purged, or null when it can. */
export function userPurgeRefusal(user: { role: string; isTestData: boolean } | null) {
  if (!user) return "unknown" as const;
  if (user.role !== "CLIENT") return "staff" as const;
  if (!user.isTestData) return "notTestData" as const;
  return null;
}

/** Why this car cannot be purged, or null. `realBookings`: its bookings by unmarked customers. */
export function vehiclePurgeRefusal(
  vehicle: { isTestData: boolean } | null,
  realBookings: number,
): PurgeRefusal | null {
  if (!vehicle) return "unknown";
  if (!vehicle.isTestData) return "notTestData";
  if (realBookings > 0) return "realBookings";
  return null;
}

/**
 * Why this booking cannot be purged on its own, or null. Any booking may be marked (a test taken
 * on a real customer or a real car): the mark is the developer's statement that it is not real.
 */
export function bookingPurgeRefusal(booking: { isTestData: boolean } | null): PurgeRefusal | null {
  if (!booking) return "unknown";
  if (!booking.isTestData) return "notTestData";
  return null;
}

/** Only customer accounts can be marked (a staff account is never purged). */
export function canMarkUser(user: { role: string }) {
  return user.role === "CLIENT";
}

const comparable = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The developer typed the name (account) or the plate (car) to confirm. Case, spaces and
 * dashes do not matter ("ab-123-cd" confirms "AB-123-CD"); an empty value never confirms.
 */
export function purgeConfirmed(typed: string, expected: string) {
  const a = comparable(typed);
  return a.length > 0 && a === comparable(expected);
}

/** What a purge removes, shown before the confirmation and written in the audit line. */
export type PurgeCounts = {
  bookings: number;
  invoices: number;
  contracts: number;
  payments: number;
  photos: number;
  scans: number;
};
