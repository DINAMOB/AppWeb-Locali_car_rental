import { describe, expect, it } from "vitest";
import {
  agencyYear,
  buildCreditNoteContent,
  buildInvoiceContent,
  formatCsvAmount,
  formatCsvDate,
  formatInvoiceNumber,
  parseInvoiceContent,
  splitVat,
  toCsv,
  VAT_RATE_BP,
} from "./invoice";

describe("splitVat", () => {
  it("extracts 8.5 % VAT from an all-taxes-included total", () => {
    // 108.50 TTC = 100.00 + 8.50
    expect(splitVat(10_850, VAT_RATE_BP)).toEqual({ netCents: 10_000, vatCents: 850 });
  });
  it("rounds the net to the nearest cent and keeps net + vat === total", () => {
    // 100.00 / 1.085 = 92.1658… -> 92.17, VAT 7.83
    expect(splitVat(10_000, VAT_RATE_BP)).toEqual({ netCents: 9_217, vatCents: 783 });
    // 1 cent: 0.92 -> 1 cent net, 0 VAT
    expect(splitVat(1, VAT_RATE_BP)).toEqual({ netCents: 1, vatCents: 0 });
    for (let total = 0; total < 5_000; total += 7) {
      const { netCents, vatCents } = splitVat(total, VAT_RATE_BP);
      expect(netCents + vatCents).toBe(total);
      expect(Number.isInteger(netCents)).toBe(true);
      expect(Math.abs(netCents - (total * 10_000) / 10_850)).toBeLessThanOrEqual(0.5);
    }
  });
  it("rounds half up", () => {
    // 3 cents at 20 %: exact net 2.5 -> 3
    expect(splitVat(3, 2_000)).toEqual({ netCents: 3, vatCents: 0 });
  });
  it("is symmetric for negative totals (credit notes)", () => {
    expect(splitVat(-10_000, VAT_RATE_BP)).toEqual({ netCents: -9_217, vatCents: -783 });
    expect(splitVat(-3, 2_000)).toEqual({ netCents: -3, vatCents: 0 });
    expect(splitVat(0, VAT_RATE_BP)).toEqual({ netCents: 0, vatCents: 0 });
  });
  it("refuses non-integer amounts", () => {
    expect(() => splitVat(10.5, VAT_RATE_BP)).toThrow(RangeError);
  });
});

describe("formatInvoiceNumber", () => {
  it("pads to six digits, one series per year", () => {
    expect(formatInvoiceNumber(2026, 1)).toBe("F-2026-000001");
    expect(formatInvoiceNumber(2027, 123_456)).toBe("F-2027-123456");
  });
  it("refuses numbers outside the series", () => {
    expect(() => formatInvoiceNumber(2026, 0)).toThrow(RangeError);
    expect(() => formatInvoiceNumber(2026, 1_000_000)).toThrow(RangeError);
  });
});

describe("agencyYear", () => {
  it("uses Réunion time (UTC+4)", () => {
    expect(agencyYear(new Date("2026-12-31T19:59:00Z"))).toBe(2026);
    expect(agencyYear(new Date("2026-12-31T20:00:00Z"))).toBe(2027);
  });
});

const source = {
  number: "F-2026-000001",
  issuedAt: new Date("2026-10-30T06:00:00Z"),
  seller: {
    name: null,
    legalForm: null,
    address: null,
    registration: null,
    vatNumber: null,
    email: null,
    phone: null,
  },
  buyer: {
    name: "Marie Client",
    email: "client@example.com",
    address: "1 rue X, 97400 Saint-Denis",
  },
  booking: {
    reference: "LOC-ABC123",
    startAt: new Date("2026-11-01T05:00:00Z"),
    endAt: new Date("2026-11-04T05:00:00Z"),
  },
  vehicle: { brand: "Renault", model: "Clio", plate: "AB-123-CD" },
  days: 3,
  dailyRateCents: 4_500,
  totalCents: 13_500,
};

describe("buildInvoiceContent / buildCreditNoteContent", () => {
  it("freezes amounts with the VAT split and payment at the counter", () => {
    const c = buildInvoiceContent(source);
    expect(c).toMatchObject({
      schema: 4,
      kind: "INVOICE",
      totalCents: 13_500,
      netCents: 12_442,
      vatCents: 1_058,
      vatRateBp: 850,
      credits: null,
      payment: { method: "COUNTER", paidAt: "2026-10-30T06:00:00.000Z" },
    });
    expect(c.lines).toEqual([
      {
        kind: "RENTAL",
        quantity: 3,
        unitPriceCents: 4_500,
        unitNetCents: 4_147,
        totalCents: 13_500,
        netCents: 12_442,
        vatCents: 1_058,
      },
    ]);
    expect(parseInvoiceContent(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
  it("negates the amounts of the credit note and references the invoice", () => {
    const invoice = buildInvoiceContent(source);
    const credit = buildCreditNoteContent(
      invoice,
      "F-2026-000002",
      new Date("2026-10-31T06:00:00Z"),
    );
    expect(credit).toMatchObject({
      kind: "CREDIT_NOTE",
      number: "F-2026-000002",
      credits: { number: "F-2026-000001", issuedAt: invoice.issuedAt },
      totalCents: -13_500,
      netCents: -12_442,
      vatCents: -1_058,
      payment: null,
    });
    expect(credit.lines[0]).toMatchObject({
      quantity: 3,
      unitPriceCents: 4_500,
      totalCents: -13_500,
    });
  });
  it("shows a discount as its own line, and the lines add up to the totals", () => {
    // 45.00 × 3 = 135.00, -10 % = 13.50 off.
    const c = buildInvoiceContent({
      ...source,
      discount: { percent: 10, amountCents: 1_350 },
      totalCents: 12_150,
    });
    expect(c.lines.map((l) => [l.kind, l.totalCents])).toEqual([
      ["RENTAL", 13_500],
      ["DISCOUNT", -1_350],
    ]);
    expect(c.lines[1].percent).toBe(10);
    expect(c.totalCents).toBe(12_150);
    for (const key of ["totalCents", "netCents", "vatCents"] as const) {
      expect(c.lines[0][key] + c.lines[1][key]).toBe(c[key]);
    }
  });
  it("cancels a discounted invoice for the amount actually billed", () => {
    const invoice = buildInvoiceContent({
      ...source,
      discount: { percent: 10, amountCents: 1_350 },
      totalCents: 12_150,
    });
    const credit = buildCreditNoteContent(invoice, "F-2026-000002", new Date("2026-11-01T06:00Z"));
    expect(credit.totalCents).toBe(-12_150);
    expect(credit.lines.map((l) => l.totalCents)).toEqual([-13_500, 1_350]);
  });
  it("bills the delivery on its own line, never discounted, lines adding up", () => {
    // 135.00 - 10 % = 121.50, plus 48.60 of delivery.
    for (const discount of [{ percent: 10, amountCents: 1_350 }, null]) {
      const rental = 13_500 - (discount?.amountCents ?? 0);
      const c = buildInvoiceContent({
        ...source,
        discount,
        delivery: { feeCents: 4_860, km: 56 },
        totalCents: rental + 4_860,
      });
      expect(c.schema).toBe(5);
      expect(c.lines.at(-1)).toMatchObject({ kind: "DELIVERY", km: 56, totalCents: 4_860 });
      expect(c.lines[0].totalCents).toBe(13_500);
      for (const key of ["totalCents", "netCents", "vatCents"] as const) {
        expect(c.lines.reduce((sum, l) => sum + l[key], 0)).toBe(c[key]);
      }
      expect(parseInvoiceContent(c).schema).toBe(5);
    }
  });
  it("bills a package once, as one flat line (D54)", () => {
    const c = buildInvoiceContent({
      ...source,
      discount: null,
      options: [{ name: "Siège enfant", dailyRateCents: 1_500, unit: "RENTAL" }],
      totalCents: 13_500 + 1_500,
    });
    expect(c.lines[0].totalCents).toBe(13_500);
    expect(c.lines.find((l) => l.kind === "OPTION")).toMatchObject({
      quantity: 1,
      flat: true,
      unitPriceCents: 1_500,
      totalCents: 1_500,
    });
  });
  it("bills each option on its own line per day, outside the discount (D47)", () => {
    // 135.00 - 10 % = 121.50, plus 3 days × 15.00 of roof tent, plus 48.60 of delivery.
    for (const discount of [{ percent: 10, amountCents: 1_350 }, null]) {
      const rental = 13_500 - (discount?.amountCents ?? 0);
      const c = buildInvoiceContent({
        ...source,
        discount,
        options: [{ name: "Tente de toit", dailyRateCents: 1_500 }],
        delivery: { feeCents: 4_860, km: 56 },
        totalCents: rental + 4_500 + 4_860,
      });
      expect(c.schema).toBe(6);
      expect(c.lines[0].totalCents).toBe(13_500);
      expect(c.lines.find((l) => l.kind === "OPTION")).toMatchObject({
        name: "Tente de toit",
        quantity: 3,
        unitPriceCents: 1_500,
        totalCents: 4_500,
      });
      for (const key of ["totalCents", "netCents", "vatCents"] as const) {
        expect(c.lines.reduce((sum, l) => sum + l[key], 0)).toBe(c[key]);
      }
      expect(parseInvoiceContent(c).schema).toBe(6);
    }
  });
  it("still reads invoices issued before discounts existed", () => {
    expect(parseInvoiceContent({ schema: 1, number: "F-1" }).number).toBe("F-1");
  });
  it("rejects unknown content", () => {
    expect(() => parseInvoiceContent({ schema: 99 })).toThrow();
    expect(() => parseInvoiceContent(null)).toThrow();
  });
});

describe("buildInvoiceContent: payment (D36 balance)", () => {
  it("is paid at issue by default, or on the date given", () => {
    expect(buildInvoiceContent({ ...source, paymentMethod: "CARD" }).payment).toEqual({
      method: "COUNTER",
      instrument: "CARD",
      paidAt: "2026-10-30T06:00:00.000Z",
    });
    const paidAt = new Date("2026-10-29T06:00:00Z");
    expect(buildInvoiceContent({ ...source, paidAt }).payment?.paidAt).toBe(paidAt.toISOString());
  });
  it("says nothing is paid when the balance is still due", () => {
    expect(
      buildInvoiceContent({ ...source, paymentMethod: "CARD", paidAt: null }).payment,
    ).toBeNull();
  });
});

describe("CSV export", () => {
  it("formats euros with a decimal comma", () => {
    expect(formatCsvAmount(123_450)).toBe("1234,50");
    expect(formatCsvAmount(-5)).toBe("-0,05");
    expect(formatCsvAmount(0)).toBe("0,00");
  });
  it("formats agency dates", () => {
    expect(formatCsvDate(new Date("2026-12-31T21:00:00Z"))).toBe("2027-01-01");
  });
  it("starts with a BOM, separates with semicolons and quotes when needed", () => {
    expect(
      toCsv([
        ["a", "b;c"],
        ['say "hi"', "é"],
      ]),
    ).toBe('﻿a;"b;c"\r\n"say ""hi""";é\r\n');
  });
  it("keeps a customer name that looks like a formula as text, numbers as numbers", () => {
    expect(toCsv([['=HYPERLINK("http://x")', "@SUM(A1)", "-12,50"]])).toBe(
      '\ufeff"\'=HYPERLINK(""http://x"")";\'@SUM(A1);-12,50\r\n',
    );
  });
});

describe("buildInvoiceContent for the after-sales partner (D34)", () => {
  it("bills the partner with its order number, paid later on the invoice", () => {
    const c = buildInvoiceContent({
      ...source,
      buyer: { name: "Citroën Exemple", email: "compta@example.com", address: null },
      order: { number: "OR-12345", driver: "Marie Client" },
    });
    expect(c.buyer.name).toBe("Citroën Exemple");
    expect(c.order).toEqual({ number: "OR-12345", driver: "Marie Client" });
    expect(c.payment).toBeNull();
  });
  it("keeps the payment line on an ordinary invoice", () => {
    expect(buildInvoiceContent(source).order).toBeNull();
    expect(buildInvoiceContent(source).payment).not.toBeNull();
  });
});

describe("buildInvoiceContent: due date and bank details (layout of 2026-12-24)", () => {
  const bank = {
    beneficiary: "Locali",
    iban: "FR76 0000",
    bic: "XXXXFRPP",
    intermediaryBic: null,
    reference: null,
  };
  it("gives a partner invoice 30 days and the bank details", () => {
    const c = buildInvoiceContent({
      ...source,
      order: { number: "CAP90355", driver: "Marie Client" },
      bank,
    });
    expect(c.dueAt).toBe("2026-11-29T06:00:00.000Z");
    expect(c.bank).toEqual(bank);
  });
  it("does the same for a balance due, nothing for a paid invoice or a credit note", () => {
    expect(buildInvoiceContent({ ...source, paidAt: null, bank }).dueAt).not.toBeNull();
    const paid = buildInvoiceContent({ ...source, bank });
    expect(paid.dueAt).toBeNull();
    expect(paid.bank).toBeNull();
    const due = buildInvoiceContent({ ...source, paidAt: null, bank });
    const credit = buildCreditNoteContent(due, "F-2026-000002", new Date());
    expect(credit.dueAt).toBeNull();
    expect(credit.bank).toBeNull();
  });
});
