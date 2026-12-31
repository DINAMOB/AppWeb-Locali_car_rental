import "server-only";
import type { Locale } from "@/i18n/routing";
import { buildContractContent } from "@/lib/contract";
import type { DocumentTemplateContent } from "@/lib/document-template";
import { buildInvoiceContent, type InvoiceContent } from "@/lib/invoice";
import { LEGAL_INFO } from "@/lib/legal-info";
import { stripTags, TERMS, termsFromMessages } from "@/lib/terms";
import type { ContractPdfData } from "./contract-pdf";
import { PDF_MESSAGES } from "./text";

// Fictitious documents for the preview of a template draft (/admin/documents): the same
// builders as real ones, on made-up data, without the database. The PDF says "sample" on top.

const ISSUED = new Date("2026-12-01T06:00:00Z");
const START = new Date("2026-12-05T05:00:00Z");
const END = new Date("2026-12-08T05:00:00Z");

/** A three-day rental with an option, a discount and the template's contract texts and clauses. */
export function sampleContract(template: DocumentTemplateContent, locale: Locale): ContractPdfData {
  const messages = PDF_MESSAGES[locale];
  const content = buildContractContent({
    locale,
    messages,
    terms: { ...TERMS, sections: termsFromMessages(messages) },
    seller: LEGAL_INFO,
    booking: {
      reference: "LOC-SAMPLE",
      startAt: START,
      endAt: END,
      dailyRateCents: 4500,
      discountCents: 1350,
      discountPercent: 10,
      options: [{ name: "Siège bébé", description: "", dailyRateCents: 500, unit: "DAY" }],
      totalCents: 13650,
      depositCents: 80000,
      driverName: "Marie Payet",
      driverBirthDate: new Date("1990-05-17T00:00:00Z"),
      driverAddress: "1 rue de Paris, 97400 Saint-Denis",
      driverLicenseNumber: "123456789012",
      driverIdNumber: "X4RTBPFW4",
      termsVersion: TERMS.version,
      termsAcceptedAt: ISSUED,
      createdByStaffName: null,
    },
    vehicle: {
      brand: "Renault",
      model: "Clio",
      year: 2024,
      plate: "AB-123-CD",
      category: "CITY",
      fuel: "PETROL",
      transmission: "MANUAL",
      seats: 5,
    },
    insurance: {
      insurerName: "Assureur Réunion",
      insurancePolicyNumber: "FLT-2026-42",
      insuranceExcessCents: 100_000,
    },
    customer: { name: "Marie Payet", email: "marie@example.com", phone: "0692 00 00 00" },
    agencyAddress: LEGAL_INFO.address,
    custom: {
      templateVersion: null,
      intro: template.contractIntro[locale],
      closing: template.contractClosing[locale],
      clauses: template.clauses[locale],
    },
  });
  return {
    reference: "LOC-SAMPLE",
    billedToPartner: false,
    contract: { number: "CTR-2026-000000", createdAt: ISSUED, content, amendments: [] },
    discountRequests: [],
    extensions: [],
    signatures: { customer: null, agency: null },
  };
}

/** The invoice of the same rental, paid at the counter by card. */
export function sampleInvoice(): InvoiceContent {
  return buildInvoiceContent({
    number: "F-2026-000000",
    issuedAt: ISSUED,
    seller: {
      name: LEGAL_INFO.companyName,
      legalForm: LEGAL_INFO.legalForm,
      address: LEGAL_INFO.address,
      registration: LEGAL_INFO.registration,
      vatNumber: LEGAL_INFO.vatNumber,
      email: LEGAL_INFO.email,
      phone: LEGAL_INFO.phone,
    },
    buyer: {
      name: "Marie Payet",
      email: "marie@example.com",
      address: "1 rue de Paris, 97400 Saint-Denis",
    },
    booking: { reference: "LOC-SAMPLE", startAt: START, endAt: END },
    vehicle: { brand: "Renault", model: "Clio", plate: "AB-123-CD" },
    days: 3,
    dailyRateCents: 4500,
    discount: { percent: 10, amountCents: 1350 },
    options: [{ name: "Siège bébé", dailyRateCents: 500, unit: "DAY" }],
    totalCents: 13650,
    paymentMethod: "CARD",
  });
}

/** An after-sales partner invoice (D40), still to pay: due date, references and bank details. */
export function samplePartnerInvoice(): InvoiceContent {
  return buildInvoiceContent({
    number: "F-2026-000001",
    issuedAt: ISSUED,
    seller: sampleInvoice().seller,
    buyer: {
      name: "Garage Exemple",
      email: "compta@example.com",
      address: "1 rue de l'Exemple, 97490 Sainte-Clotilde",
      vatNumber: "FR00123456789",
    },
    order: {
      number: "CAP00000",
      driver: "Marie Payet",
      plate: "AB-123-CD",
      repairOrder: "OR000000",
    },
    booking: { reference: "LOC-SAMPLE", startAt: START, endAt: END },
    vehicle: { brand: "Citroën", model: "C3", plate: "EF-456-GH" },
    days: 3,
    dailyRateCents: 3200,
    totalCents: 9600,
    bank: {
      beneficiary: LEGAL_INFO.companyName,
      iban: "FR76 0000 0000 0000 0000 0000 000",
      bic: "XXXXFRPPXXX",
      intermediaryBic: null,
      reference: null,
    },
  });
}

/** The built-in terms of `locale`, tags reduced to text. */
export function sampleTerms(locale: Locale) {
  const messages = PDF_MESSAGES[locale];
  return {
    title: messages.Terms.title,
    version: TERMS.version,
    date: TERMS.date,
    sections: termsFromMessages(messages).map((s) => ({
      key: s.key,
      title: stripTags(s.title),
      paragraphs: s.paragraphs.map(stripTags),
    })),
  };
}
