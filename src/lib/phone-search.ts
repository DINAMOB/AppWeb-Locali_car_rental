/**
 * Digits to look for in stored phones, from what staff typed in a search box. Phones are stored
 * as typed ("0692 11 22 33", "+262 692 11 22 33"): leading zeros and the Réunion code are dropped
 * so "0692 11", "692 11" and "+262 692 11" all find both forms. Null when too short to mean a phone.
 */
export function phoneSearchDigits(q: string): string | null {
  const digits = q
    .replace(/\D/g, "")
    .replace(/^0+/, "")
    .replace(/^262(?=\d{6})/, "");
  return digits.length >= 4 ? digits : null;
}
