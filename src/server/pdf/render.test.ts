import { describe, expect, it } from "vitest";
import { DEFAULT_DOCUMENT_TEMPLATE } from "@/lib/document-template";
import { maskContractForEmail } from "@/lib/pdf-mask";
import { buildInvoicePdf, renderSamplePdf } from "./build";
import { ContractPdf } from "./contract-pdf";
import { pageMargins } from "./layout";
import { sampleContract, sampleInvoice, samplePartnerInvoice } from "./samples";

const isPdf = (content: Buffer) => {
  expect(content.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(content.length).toBeGreaterThan(1024);
};

const TEMPLATE = {
  ...DEFAULT_DOCUMENT_TEMPLATE,
  logo: "dark" as const,
  contact: "Locali · 0692 20 01 44\ncontact@locali.re",
  footer: { fr: "SAS LOCALI au capital de 1 000 €", en: "LOCALI SAS" },
  contractIntro: { fr: "Bienvenue chez Locali.", en: "Welcome to Locali." },
  clauses: {
    fr: [{ title: "Animaux", text: "Interdits à bord, sauf accord écrit de l'agence." }],
    en: [{ title: "Pets", text: "Not allowed, unless the agency agrees in writing." }],
  },
};

describe("PDF rendering", () => {
  it("renders the sample contract, invoice and terms in both languages", async () => {
    for (const locale of ["fr", "en"] as const) {
      for (const kind of ["contract", "invoice", "terms"] as const) {
        const file = await renderSamplePdf(kind, TEMPLATE, locale);
        isPdf(file.content);
        expect(file.filename).toMatch(/\.pdf$/);
      }
    }
  }, 60_000);

  it("draws French amounts and dates (U+202F) and a credit note", async () => {
    const invoice = { ...sampleInvoice(), kind: "CREDIT_NOTE" as const, totalCents: -1_234_550 };
    const file = await buildInvoicePdf(invoice, DEFAULT_DOCUMENT_TEMPLATE, "fr");
    isPdf(file.content);
    expect(file.filename).toBe("avoir-F-2026-000000.pdf");
  }, 30_000);

  it("renders a partner invoice still to pay: due date and bank details", async () => {
    const invoice = samplePartnerInvoice();
    expect(invoice.dueAt).toBe("2026-12-31T06:00:00.000Z"); // issued 1 Dec + 30 days
    expect(invoice.bank?.iban).toBeTruthy();
    for (const locale of ["fr", "en"] as const) {
      isPdf((await buildInvoicePdf(invoice, DEFAULT_DOCUMENT_TEMPLATE, locale)).content);
    }
  }, 30_000);

  it("names the contract file after its number", async () => {
    const file = await renderSamplePdf("contract", DEFAULT_DOCUMENT_TEMPLATE, "en");
    expect(file.filename).toBe("contract-CTR-2026-000000.pdf");
  }, 30_000);
});

describe("contract of a courtesy car (D82)", () => {
  /** Everything the document says, prices written as "1 234,56 €" with any kind of space. */
  const says = (billedToPartner: boolean) => {
    const sample = sampleContract(TEMPLATE, "fr");
    const { content } = sample.contract;
    const price = { ...content.price, dailyRateCents: 123_456, totalCents: 234_567 };
    const at = new Date("2026-12-01T06:00:00Z");
    const tree = ContractPdf({
      data: {
        ...sample,
        billedToPartner,
        contract: {
          ...sample.contract,
          content: { ...content, price },
          amendments: [
            {
              number: 1,
              createdAt: at,
              createdByName: "Agence",
              content: {
                additionalDriver: null,
                pickupPlace: null,
                returnPlace: null,
                clause: null,
                schedule: {
                  startAt: content.period.startAt,
                  endAt: content.period.endAt,
                  days: 3,
                  totalCents: 345_678,
                  previousTotalCents: 234_567,
                  dailyRateCents: 456_789,
                  previousDailyRateCents: 123_456,
                },
              },
            },
          ],
        },
        extensions: [{ newEndAt: at, extraCents: 567_891, totalCents: 678_912, decidedAt: at }],
      },
      template: TEMPLATE,
      locale: "fr",
      variant: "email",
    });
    return JSON.stringify(tree, (key, value) => (key.startsWith("_") ? undefined : value)).replace(
      /\s/g,
      " ",
    );
  };
  const AMOUNTS = ["1 234,56", "2 345,67", "3 456,78", "4 567,89", "5 678,91", "6 789,12"];

  it("never shows its customer an amount, only that the partner pays", () => {
    const text = says(true);
    for (const amount of AMOUNTS) expect(text).not.toContain(amount);
    expect(text).toContain("Pris en charge par le partenaire");
  });

  it("keeps every amount on a rental the customer pays", () => {
    const text = says(false);
    for (const amount of AMOUNTS) expect(text).toContain(amount);
  });
});

describe("pageMargins", () => {
  it("keeps the default margins for a short header and footer", () => {
    expect(pageMargins("", "")).toEqual({ paddingTop: 96, paddingBottom: 72 });
    expect(pageMargins("Locali\n0692 20 01 44", "SAS LOCALI")).toEqual({
      paddingTop: 96,
      paddingBottom: 72,
    });
  });

  it("makes room for a long contact block and legal footer", () => {
    const contact = Array.from({ length: 8 }, (_, i) => `Line ${i}`).join("\n");
    const footer = "Mentions légales ".repeat(33);
    const { paddingTop, paddingBottom } = pageMargins(contact, footer);
    // 8 contact lines at ~10 pt under 24 pt of margin; 7 footer lines at ~11.5 pt.
    expect(paddingTop).toBeGreaterThan(24 + 8 * 10 + 12);
    expect(paddingBottom).toBeGreaterThan(24 + 7 * 11.25 + 12);
  });
});

describe("maskContractForEmail", () => {
  it("withholds licence, identity and birth date without touching the original", () => {
    const { content } = sampleContract(DEFAULT_DOCUMENT_TEMPLATE, "fr").contract;
    const before = JSON.stringify(content);
    const amendments = [
      {
        number: 1,
        content: {
          additionalDriver: { name: "Jean Hoarau", licenseNumber: "987654321", idNumber: "ID9" },
          pickupPlace: null,
          returnPlace: null,
          clause: null,
        },
      },
      { number: 2, content: null },
    ];
    const masked = maskContractForEmail(content, amendments, "[withheld]");
    expect(masked.content.driver).toEqual({
      name: content.driver.name,
      address: content.driver.address,
      birthDate: "[withheld]",
      licenseNumber: "[withheld]",
      idNumber: "[withheld]",
    });
    expect(masked.amendments[0].content?.additionalDriver).toEqual({
      name: "Jean Hoarau",
      licenseNumber: "[withheld]",
      idNumber: "[withheld]",
    });
    expect(masked.amendments[1]).toBe(amendments[1]);
    expect(JSON.stringify(masked)).not.toContain("123456789012");
    expect(JSON.stringify(masked)).not.toContain("987654321");
    // The frozen content is what the signature covers: never changed.
    expect(JSON.stringify(content)).toBe(before);
    expect(amendments[0].content?.additionalDriver.licenseNumber).toBe("987654321");
  });
  it("withholds both drivers of a corrected contract", () => {
    const { content } = sampleContract(DEFAULT_DOCUMENT_TEMPLATE, "fr").contract;
    const person = {
      name: "Jean Hoarau",
      birthDate: "1984-04-15",
      address: "1 rue de Paris",
      licenseNumber: "987654321",
      idNumber: null,
    };
    const change = {
      additionalDriver: null,
      pickupPlace: null,
      returnPlace: null,
      clause: null,
      driver: {
        ...person,
        previous: { ...person, birthDate: "2008-04-15", idNumber: "ID9" },
        depositCents: 0,
      },
    };
    const masked = maskContractForEmail(content, [{ number: 1, content: change }], "[withheld]");
    const text = JSON.stringify(masked.amendments);
    for (const secret of ["1984-04-15", "2008-04-15", "987654321", "ID9"]) {
      expect(text).not.toContain(secret);
    }
    expect(masked.amendments[0].content?.driver).toMatchObject({
      name: "Jean Hoarau",
      idNumber: null,
    });
    expect(change.driver.birthDate).toBe("1984-04-15");
  });
  it("keeps a missing value missing and an absent field absent", () => {
    const { content } = sampleContract(DEFAULT_DOCUMENT_TEMPLATE, "fr").contract;
    const old = {
      ...content,
      driver: { name: null, birthDate: null, address: null, licenseNumber: null },
    };
    const masked = maskContractForEmail(old, [], "[withheld]").content.driver;
    expect(masked).toEqual({ name: null, birthDate: null, address: null, licenseNumber: null });
  });
});
