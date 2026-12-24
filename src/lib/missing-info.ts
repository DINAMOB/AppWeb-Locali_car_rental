// What a vehicle or a booking still lacks, shown to the agency as "To complete" (owner request
// 2026-12-24, after the restore of the 10 December data). Never blocks anything: the blocking
// rules stay where they are (checkInspectable, vehicleBlockers); this only says what to fill in.

import { hasRealEmail } from "@/lib/client-email";
import { isPaperRental } from "@/lib/paper-booking";

export const VEHICLE_GAPS = ["photo", "plate", "technicalInspection", "mileage"] as const;
export type VehicleGap = (typeof VEHICLE_GAPS)[number];

export const BOOKING_GAPS = ["phone", "email", "license"] as const;
export type BookingGap = (typeof BOOKING_GAPS)[number];

/**
 * A plate as a French registration reads: SIV "AB-123-CD", or the older "123 ABC 974". Other
 * plates are accepted by the vehicle form (import, W garage), but are worth a second look.
 */
export function isRegularPlate(plate: string): boolean {
  const p = plate.trim().toUpperCase();
  return /^[A-Z]{2}-\d{3}-[A-Z]{2}$/.test(p) || /^\d{1,4} ?[A-Z]{1,3} ?\d{2,3}$/.test(p);
}

export function vehicleGaps(v: {
  imageUrl: string | null;
  plate: string;
  technicalInspectionDueOn: Date | null;
  lastServiceKm: number | null;
}): VehicleGap[] {
  const gaps: VehicleGap[] = [];
  if (!v.imageUrl) gaps.push("photo");
  if (!isRegularPlate(v.plate)) gaps.push("plate");
  if (!v.technicalInspectionDueOn) gaps.push("technicalInspection");
  if (v.lastServiceKm == null) gaps.push("mileage");
  return gaps;
}

/**
 * Only for a booking still to come or under way: an archived one is not worth completing.
 * The customer's details are what the agency needs to reach them and to hand the keys over.
 * A rental already under way on paper (D28) asks for no driver detail (owner request
 * 2026-12-24): neither phone nor licence.
 */
export function bookingGaps(b: {
  status: string;
  createdAt: Date;
  startAt: Date;
  user: { phone: string | null; email: string; licenseNumber: string | null };
}): BookingGap[] {
  if (b.status !== "PENDING" && b.status !== "CONFIRMED") return [];
  const paper = isPaperRental(b);
  const gaps: BookingGap[] = [];
  if (!paper && !b.user.phone?.trim()) gaps.push("phone");
  if (!hasRealEmail(b.user.email)) gaps.push("email");
  if (!paper && !b.user.licenseNumber?.trim()) gaps.push("license");
  return gaps;
}
