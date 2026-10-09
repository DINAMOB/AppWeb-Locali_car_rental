import { randomInt } from "node:crypto";

// No 0/O or 1/I: the reference is read over the phone and typed by hand.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LENGTH = 6; // 32^6 ≈ 1 billion combinations

export const BOOKING_REFERENCE_PATTERN = /^LOC-[A-HJ-NP-Z2-9]{6}$/;

/** e.g. "LOC-7KQ2MX". Uniqueness is enforced by the database; retry on conflict. */
export function generateBookingReference(): string {
  let code = "";
  for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `LOC-${code}`;
}
