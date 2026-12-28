// Reads the text of an identity document or a driving licence photographed at the counter
// (src/lib/photo-text.ts). Pure: tests. Always a proposal staff compares with the original: what is
// not sure is left out rather than guessed (check digits of the machine-readable zone).

export type IdentityScan = {
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  idDocumentNumber?: string;
};

export type LicenseScan = {
  licenseNumber?: string;
  /** Column 10, line B, on the back: the day the licence was obtained. */
  licenseIssuedOn?: string;
  licenseExpiresOn?: string;
};

/** Check digit of ICAO 9303: weights 7, 3, 1; letters count from A = 10, "<" is 0. */
export function mrzCheckDigit(text: string): number {
  const value = (c: string) =>
    c === "<" ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - "A".charCodeAt(0) + 10;
  return [...text].reduce((sum, c, i) => sum + value(c) * [7, 3, 1][i % 3], 0) % 10;
}

/** Letters the recognition takes for digits, where only digits can stand. */
const asDigits = (s: string) =>
  s
    .replace(/[OQD]/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/Z/g, "2")
    .replace(/S/g, "5")
    .replace(/B/g, "8");

const checked = (text: string, digit: string) =>
  /^\d$/.test(digit) && mrzCheckDigit(text) === Number(digit);

/** A real calendar day "YYYY-MM-DD", or undefined. */
function day(year: number, month: number, date: number): string | undefined {
  const d = new Date(Date.UTC(year, month - 1, date));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== date) {
    return undefined;
  }
  return d.toISOString().slice(0, 10);
}

/** YYMMDD of a birth: this century only when that is in the past. */
function mrzBirth(text: string, today: string): string | undefined {
  const [y, m, d] = [text.slice(0, 2), text.slice(2, 4), text.slice(4, 6)].map(Number);
  const recent = day(2000 + y, m, d);
  return recent && recent <= today ? recent : day(1900 + y, m, d);
}

/** "MARIE<<JEAN" pieces to "Marie Jean"; the zone has no accents. */
function mrzName(text: string): string | undefined {
  const words = text.replace(/</g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.some((w) => !/^[A-Z]+$/.test(w))) return undefined;
  return words.map((w) => w[0] + w.slice(1).toLowerCase()).join(" ");
}

/** "SURNAME<<GIVEN<NAMES<<<<" (what follows the names is filler). */
function mrzNames(text: string): Pick<IdentityScan, "firstName" | "lastName"> {
  const [last, first] = text.split("<<");
  const lastName = mrzName(last ?? "");
  // The first given name only, as on a contract.
  const firstName = mrzName((first ?? "").split("<")[0] ?? "");
  return { ...(lastName && { lastName }), ...(firstName && { firstName }) };
}

/**
 * Identity card, residence permit or passport, from its machine-readable zone: three lines of 30
 * (cards), two of 44 (passports), two of 36 (French cards before 2021).
 */
export function readIdentity(text: string, today: string): IdentityScan {
  const lines = text
    .toUpperCase()
    .split(/\r?\n/)
    .map((l) => l.replace(/[«‹]/g, "<").replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 24);
  for (let i = 0; i < lines.length; i++) {
    const [a, b = "", c = ""] = lines.slice(i, i + 3);
    // Passport: P<FRASURNAME<<GIVEN / number, nationality, birth…
    if (/^P[A-Z<][A-Z]{3}/.test(a) && b.length >= 28) {
      const birth = asDigits(b.slice(13, 20));
      if (!checked(birth.slice(0, 6), birth[6])) continue;
      const number = b.slice(0, 9);
      return {
        ...mrzNames(a.slice(5)),
        birthDate: mrzBirth(birth, today),
        ...(checked(number, asDigits(b[9])) && { idDocumentNumber: number.replace(/</g, "") }),
      };
    }
    // French card before 2021: IDFRA surname / number, given names, birth.
    if (/^IDFRA/.test(a) && b.length >= 34 && a.length >= 34) {
      const birth = asDigits(b.slice(27, 34));
      if (checked(birth.slice(0, 6), birth[6])) {
        const lastName = mrzName(a.slice(5, 30));
        const firstName = mrzName(b.slice(13, 27).split("<")[0]);
        const number = b.slice(0, 12);
        return {
          ...(lastName && { lastName }),
          ...(firstName && { firstName }),
          birthDate: mrzBirth(birth, today),
          ...(checked(number, asDigits(b[12])) && { idDocumentNumber: number.replace(/</g, "") }),
        };
      }
    }
    // Card of three lines: type and number / birth, sex, expiry / names.
    if (/^[ACI][A-Z<][A-Z]{3}/.test(a)) {
      const birth = asDigits(b.slice(0, 7));
      if (!checked(birth.slice(0, 6), birth[6])) continue;
      const number = a.slice(5, 14);
      return {
        ...mrzNames(c),
        birthDate: mrzBirth(birth, today),
        ...(checked(number, asDigits(a[14])) && { idDocumentNumber: number.replace(/</g, "") }),
      };
    }
  }
  return {};
}

// The dots are small: often lost by the reading.
const PRINTED_DAY = String.raw`(\d{2})[./\-, ]{0,2}(\d{2})[./\-, ]{0,2}(\d{4}|\d{2})(?!\d)`;

function printedDay(m: RegExpExecArray | null): string | undefined {
  if (!m) return undefined;
  const year = Number(m[3]);
  // Two digits (back of the card): this century up to the licences of the coming years.
  return day(m[3].length === 4 ? year : year < 70 ? 2000 + year : 1900 + year, +m[2], +m[1]);
}

/**
 * European card licence. Front: number (5) and expiry (4b). Back: the day it was obtained (column
 * 10, line B). Never 4a, the day the card was made: a renewed card would turn an old driver into a
 * new one. The old paper licence is typed.
 */
export function readLicense(text: string, today: string): LicenseScan {
  const upper = text.toUpperCase();
  const number = /(?:^|\s)5\s*[.,:]\s*([A-Z0-9][A-Z0-9 ]{5,18}[A-Z0-9])/m
    .exec(upper)?.[1]
    // Another field may follow on the same line.
    .split(/\s{2,}/)[0]
    .replace(/\s/g, "");
  const expires = printedDay(
    new RegExp(String.raw`4\s*[B8]\s*[.,:]?\s*${PRINTED_DAY}`).exec(upper),
  );
  const issued = printedDay(
    new RegExp(String.raw`^[^A-Z0-9]*B(?![A-Z0-9])[^0-9\n]*${PRINTED_DAY}`, "m").exec(upper),
  );
  return {
    ...(number &&
      /\d{2}/.test(number) &&
      /^[A-Z0-9]{6,20}$/.test(number) && { licenseNumber: number }),
    ...(expires && { licenseExpiresOn: expires }),
    ...(issued && issued <= today && { licenseIssuedOn: issued }),
  };
}
