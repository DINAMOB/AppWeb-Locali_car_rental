import "server-only";
import { createFormatter, createTranslator, type Messages } from "next-intl";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import type { Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/date-format";
import { AGENCY_TIME_ZONE } from "@/lib/invoice";
import { formatCents } from "@/lib/money";

export const PDF_MESSAGES = { fr, en } satisfies Record<Locale, Messages>;

/**
 * Text as the PDF fonts can draw it. Intl (French) puts a narrow no-break space (U+202F) in
 * amounts and dates, which Poppins has no glyph for: a plain no-break space looks the same.
 */
export function pdfText(text: string): string {
  return text.replace(/ /g, " ");
}

/** Amounts and dates in the document's language, at the agency (Indian/Reunion). */
export function pdfFormatter(locale: Locale) {
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  return {
    money: (cents: number) => pdfText(formatCents(format, cents)),
    /** "17 décembre 2026". */
    dateLong: (value: Date) => pdfText(format.dateTime(value, { dateStyle: "long" })),
    /** "22/12/2026" (invoice dates, owner's model). */
    dateShort: (value: Date) => pdfText(format.dateTime(value, { dateStyle: "short" })),
    /** A calendar day stored as "YYYY-MM-DD" (a birth date): read and shown in UTC. */
    day: (iso: string) =>
      pdfText(format.dateTime(new Date(iso), { dateStyle: "long", timeZone: "UTC" })),
    dateTime: (value: Date) => pdfText(formatDateTime(format, value)),
    percent: (ratio: number) =>
      pdfText(format.number(ratio, { style: "percent", maximumFractionDigits: 2 })),
  };
}
export type PdfFormatter = ReturnType<typeof pdfFormatter>;

/** A next-intl translator whose output the PDF fonts can draw (see pdfText). */
export function pdfTranslator<N extends "Contract" | "Cars" | "Invoice" | "Pdf" | "Terms">(
  locale: Locale,
  namespace: N,
) {
  const t = createTranslator({ locale, messages: PDF_MESSAGES[locale], namespace });
  return ((key: string, values?: Record<string, string | number>) =>
    pdfText((t as unknown as (k: string, v?: unknown) => string)(key, values))) as (
    key: Parameters<typeof t>[0],
    values?: Record<string, string | number>,
  ) => string;
}
