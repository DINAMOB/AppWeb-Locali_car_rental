// Invoices and credit notes: pure helpers (VAT, numbering, frozen content, CSV export).
// Database side: src/server/invoices.ts. Display: src/components/invoice-document.tsx.

import type { PaymentMethod } from "./payment";
import { optionTotalCents, type OptionUnit } from "./rental-options";

/** VAT rate in La Réunion (DOM, art. 296 CGI), in basis points: 850 = 8.5 %. */
export const VAT_RATE_BP = 850;

/** Time zone of the agency: decides the invoice year and the dates printed on it. */
export const AGENCY_TIME_ZONE = "Indian/Reunion";

/**
 * Prices are all taxes included (TTC): the VAT is extracted from the total, in integer cents.
 * net = round(total × 10000 / (10000 + rate)), vat = total − net, so net + vat === total
 * always. Symmetric for negative totals (credit notes): splitVat(-x) is -splitVat(x).
 */
export function splitVat(
  totalCents: number,
  rateBp: number,
): { netCents: number; vatCents: number } {
  if (!Number.isInteger(totalCents) || !Number.isInteger(rateBp) || rateBp < 0) {
    throw new RangeError("splitVat expects integer cents and a non-negative rate");
  }
  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const denominator = 10_000 + rateBp;
  // Round half up on the absolute value, in integers only (no floating point).
  const absNet = Math.floor((abs * 10_000 * 2 + denominator) / (denominator * 2));
  const netCents = sign * absNet;
  return { netCents: netCents === 0 ? 0 : netCents, vatCents: totalCents - netCents };
}

/**
 * Invoices and credit notes share ONE continuous series per year: F-2026-000001, F-2026-000002…
 * French law (CGI ann. II art. 242 nonies A) requires a unique, chronological number without
 * gaps; one series for both documents satisfies it and is the simplest to audit (the
 * accountant sees every document in order). A separate "A-" series would also be legal but
 * needs a second counter for no benefit here. InvoiceCounter is keyed by year only.
 */
export function formatInvoiceNumber(year: number, n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999_999)
    throw new RangeError("invoice number out of range");
  return `F-${year}-${String(n).padStart(6, "0")}`;
}

/** Year of `now` at the agency (Réunion): a document issued on 31 Dec 22:00 local time is of that year. */
export function agencyYear(now: Date): number {
  const year = new Intl.DateTimeFormat("en-US", { timeZone: AGENCY_TIME_ZONE, year: "numeric" })
    .formatToParts(now)
    .find((p) => p.type === "year")?.value;
  return Number(year);
}

type Nullable = string | null;

/**
 * Everything printed on an invoice, frozen at issue (Invoice.content): editing the vehicle, the
 * customer profile or the legal details later never changes an issued document. Language
 * independent: dates are ISO strings, labels come from the translations (namespace Invoice).
 * Bump `schema` and keep reading the old shape if this type ever changes.
 */
export type InvoiceContent = {
  /**
   * 2 added the DISCOUNT line. 4 added `order` (after-sales partner invoices, D34). 5 added the
   * DELIVERY line (D38). 6 added the OPTION lines (D47). 7 added the return fee lines,
   * LATE_RETURN and FUEL (D59).
   */
  schema: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  kind: "INVOICE" | "CREDIT_NOTE";
  number: string;
  issuedAt: string;
  /** Credit note only: the invoice it cancels. */
  credits: { number: string; issuedAt: string } | null;
  /** From the legal notice in force at issue time (/admin/legal); null = not filled in yet (shown "to be completed"). */
  seller: {
    name: Nullable;
    legalForm: Nullable;
    address: Nullable;
    registration: Nullable;
    vatNumber: Nullable;
    email: Nullable;
    phone: Nullable;
  };
  /**
   * The driver snapshot of the booking (name and address at booking time), or the after-sales
   * partner who pays for a courtesy car (D34).
   */
  buyer: { name: string; email: string; address: Nullable; vatNumber?: Nullable };
  /**
   * Partner invoice only: its purchase-order number, who drove the courtesy car, the plate of the
   * customer car in repair (plate: added 2026-12-04) and the partner's repair-order number when
   * given (repairOrder: added 2026-12-18). Both absent from earlier invoices.
   */
  order?: { number: string; driver: string; plate?: string; repairOrder?: string } | null;
  booking: { reference: string; startAt: string; endAt: string };
  vehicle: { brand: string; model: string; plate: string };
  /**
   * One line per billed item: the rental, then its discount if any, as a negative line. Lines
   * add up to the totals. Amounts change sign on a credit note.
   */
  lines: {
    kind: "RENTAL" | "DISCOUNT" | "DELIVERY" | "OPTION" | "LATE_RETURN" | "FUEL";
    /** DISCOUNT line only. */
    percent?: number;
    /** OPTION line only: its name as agreed on the booking (quantity: days). */
    name?: string;
    /** OPTION only: a package (D54), one at its whole price rather than per day. */
    flat?: boolean;
    /** LATE_RETURN: started hours late; FUEL: eighths of the gauge missing (D59). */
    units?: number;
    /** DELIVERY line only: kilometres billed, null when an address could not be checked. */
    km?: number | null;
    quantity: number;
    unitPriceCents: number;
    unitNetCents: number;
    totalCents: number;
    netCents: number;
    vatCents: number;
  }[];
  vatRateBp: number;
  totalCents: number;
  netCents: number;
  vatCents: number;
  /**
   * Added 2026-12-24 (new invoice layout), absent from earlier invoices. `dueAt`: payment due
   * date, on an invoice still to pay (partner, balance due): issue + INVOICE_PAYMENT_DAYS. `bank`:
   * where to pay it, from the legal details in force at issue (null fields: "to be completed").
   */
  dueAt?: string | null;
  bank?: InvoiceBank | null;
  /** How the invoice was settled; null on a credit note (a refund is a separate matter). */
  /** COUNTER: taken by staff (instrument: how). ONLINE: by card through Stripe. */
  payment: { method: "COUNTER" | "ONLINE"; instrument?: PaymentMethod; paidAt: string } | null;
};

export type InvoiceBank = {
  beneficiary: Nullable;
  iban: Nullable;
  bic: Nullable;
  intermediaryBic: Nullable;
  reference: Nullable;
};

/** Days given to pay an invoice not settled at issue (partner invoices, a balance due). */
export const INVOICE_PAYMENT_DAYS = 30;

export type InvoiceSource = {
  number: string;
  issuedAt: Date;
  seller: InvoiceContent["seller"];
  buyer: InvoiceContent["buyer"];
  booking: { reference: string; startAt: Date; endAt: Date };
  vehicle: InvoiceContent["vehicle"];
  /** Billed days (rentalDays) and the daily rate frozen on the booking, TTC. */
  days: number;
  dailyRateCents: number;
  /** Frozen on the booking, already taken off totalCents. */
  discount?: { percent: number; amountCents: number } | null;
  /** Delivery and collection (D38), already in totalCents. */
  delivery?: { feeCents: number; km: number | null } | null;
  /** Options taken (D47), already in totalCents: `days` × their rate each, never discounted. */
  options?: { name: string; dailyRateCents: number; unit?: OptionUnit }[];
  /** Return fees decided by staff (D59), already in totalCents, never discounted. */
  charges?: { kind: "LATE_RETURN" | "FUEL"; quantity: number; amountCents: number }[];
  totalCents: number;
  vatRateBp?: number;
  paymentMethod?: PaymentMethod;
  /** When it was paid: the issue date by default; null = not settled yet (a balance is due). */
  paidAt?: Date | null;
  /** Billed to the after-sales partner: paid later on this invoice, not at the counter. */
  order?: { number: string; driver: string; plate?: string; repairOrder?: string } | null;
  /** Where to pay, printed only when the invoice is still to pay. */
  bank?: InvoiceBank | null;
};

/** Content of the invoice issued when the booking is paid (at the counter, for now). */
export function buildInvoiceContent(s: InvoiceSource): InvoiceContent {
  const vatRateBp = s.vatRateBp ?? VAT_RATE_BP;
  const { netCents, vatCents } = splitVat(s.totalCents, vatRateBp);
  const discount = s.discount ?? null;
  const delivery = s.delivery && s.delivery.feeCents > 0 ? s.delivery : null;
  const deliveryCents = delivery?.feeCents ?? 0;
  const options = (s.options ?? []).map((o) => ({ ...o, totalCents: optionTotalCents(o, s.days) }));
  const optionsCents = options.reduce((sum, o) => sum + o.totalCents, 0);
  const charges = (s.charges ?? []).filter((c) => c.amountCents !== 0);
  const chargesCents = charges.reduce((sum, c) => sum + c.amountCents, 0);
  const rentalTotal =
    s.totalCents - deliveryCents - optionsCents - chargesCents + (discount?.amountCents ?? 0);
  type Line = InvoiceContent["lines"][number];
  const line = (fields: Omit<Line, "unitNetCents" | "netCents" | "vatCents">): Line => {
    const split = splitVat(fields.totalCents, vatRateBp);
    return {
      ...fields,
      unitNetCents: splitVat(fields.unitPriceCents, vatRateBp).netCents,
      netCents: split.netCents,
      vatCents: split.vatCents,
    };
  };
  const lines: Line[] = [
    line({
      kind: "RENTAL",
      quantity: s.days,
      unitPriceCents: s.dailyRateCents,
      totalCents: rentalTotal,
    }),
    ...(discount
      ? [
          line({
            kind: "DISCOUNT",
            percent: discount.percent,
            quantity: 1,
            unitPriceCents: -discount.amountCents,
            totalCents: -discount.amountCents,
          }),
        ]
      : []),
    ...options.map((o) =>
      line({
        kind: "OPTION",
        name: o.name,
        // A package (D54): one, at its whole price.
        quantity: o.unit === "RENTAL" ? 1 : s.days,
        ...(o.unit === "RENTAL" ? { flat: true } : {}),
        unitPriceCents: o.dailyRateCents,
        totalCents: o.totalCents,
      }),
    ),
    ...(delivery
      ? [
          line({
            kind: "DELIVERY",
            km: delivery.km,
            quantity: 1,
            unitPriceCents: deliveryCents,
            totalCents: deliveryCents,
          }),
        ]
      : []),
    ...charges.map((c) =>
      line({
        kind: c.kind,
        units: c.quantity,
        quantity: 1,
        unitPriceCents: c.amountCents,
        totalCents: c.amountCents,
      }),
    ),
  ];
  // Rounding never breaks lines = totals: one line takes what is left, the discount when there
  // is one (its unit amount is the line itself), else the last line. Single-unit lines show the
  // same net per unit as in total.
  const balancing = discount ? 1 : lines.length - 1;
  if (balancing > 0) {
    const others = lines.filter((_, i) => i !== balancing);
    const l = lines[balancing];
    l.netCents = netCents - others.reduce((sum, o) => sum + o.netCents, 0);
    l.vatCents = vatCents - others.reduce((sum, o) => sum + o.vatCents, 0);
    if (l.quantity === 1) l.unitNetCents = l.netCents;
  }
  // Still to pay: a partner invoice, or a balance due (paidAt null).
  const due = !!s.order || s.paidAt === null;
  return {
    schema: charges.length > 0 ? 7 : options.length > 0 ? 6 : delivery ? 5 : 4,
    kind: "INVOICE",
    number: s.number,
    issuedAt: s.issuedAt.toISOString(),
    credits: null,
    seller: s.seller,
    buyer: s.buyer,
    order: s.order ?? null,
    booking: {
      reference: s.booking.reference,
      startAt: s.booking.startAt.toISOString(),
      endAt: s.booking.endAt.toISOString(),
    },
    vehicle: s.vehicle,
    lines,
    vatRateBp,
    totalCents: s.totalCents,
    netCents,
    vatCents,
    dueAt: due
      ? new Date(s.issuedAt.getTime() + INVOICE_PAYMENT_DAYS * 86_400_000).toISOString()
      : null,
    bank: due ? (s.bank ?? null) : null,
    // A partner invoice is paid later, on the invoice itself: no payment line yet.
    payment:
      s.order || s.paidAt === null
        ? null
        : {
            method: s.paymentMethod === "ONLINE" ? "ONLINE" : "COUNTER",
            instrument: s.paymentMethod,
            paidAt: (s.paidAt ?? s.issuedAt).toISOString(),
          },
  };
}

/**
 * Credit note cancelling `invoice` in full: same seller, buyer and lines, amounts negated,
 * reference to the cancelled invoice. Quantities and unit prices keep their sign.
 */
export function buildCreditNoteContent(
  invoice: InvoiceContent,
  number: string,
  issuedAt: Date,
): InvoiceContent {
  const neg = (n: number) => (n === 0 ? 0 : -n);
  return {
    ...invoice,
    kind: "CREDIT_NOTE",
    number,
    issuedAt: issuedAt.toISOString(),
    credits: { number: invoice.number, issuedAt: invoice.issuedAt },
    lines: invoice.lines.map((l) => ({
      ...l,
      totalCents: neg(l.totalCents),
      netCents: neg(l.netCents),
      vatCents: neg(l.vatCents),
    })),
    totalCents: neg(invoice.totalCents),
    netCents: neg(invoice.netCents),
    vatCents: neg(invoice.vatCents),
    dueAt: null,
    bank: null,
    payment: null,
  };
}

/** Reads Invoice.content back (Prisma types it as Json). Throws on an unknown schema. */
export function parseInvoiceContent(json: unknown): InvoiceContent {
  const schema = typeof json === "object" && json ? (json as { schema?: unknown }).schema : null;
  if (
    schema !== 1 &&
    schema !== 2 &&
    schema !== 3 &&
    schema !== 4 &&
    schema !== 5 &&
    schema !== 6 &&
    schema !== 7
  )
    throw new Error("Unknown invoice content schema");
  return json as InvoiceContent;
}

// --- Accounting export (CSV) ---

/** "1234,50": euros with a decimal comma and no grouping, as French spreadsheets expect. */
export function formatCsvAmount(cents: number): string {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  })
    .format(cents / 100)
    .replace("−", "-");
}

/** "2026-10-30": calendar date at the agency, sortable in a spreadsheet. */
export function formatCsvDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: AGENCY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function csvCell(value: string): string {
  // A cell starting with = + - @ (or a tab/CR) is a formula for Excel: kept as text with a quote.
  // Plain numbers stay numbers (credit note amounts are negative: "-12,50").
  const formula = /^[=+\-@\t\r]/.test(value) && !/^-?\d[\d\s.,]*$/.test(value);
  const safe = formula ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * Semicolon-separated CSV (the separator French Excel expects), CRLF line ends, with a UTF-8
 * byte order mark so Excel reads accents correctly.
 */
export function toCsv(rows: string[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
