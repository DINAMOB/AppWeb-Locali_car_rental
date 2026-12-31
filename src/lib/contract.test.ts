import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import {
  acceptanceText,
  buildContractContent,
  formatContractNumber,
  parseContractContent,
  type ContractInput,
} from "./contract";
import { LEGAL_INFO } from "./legal-info";
import { TERMS, termsFromMessages } from "./terms";

const input = (overrides: Partial<ContractInput> = {}): ContractInput => ({
  locale: "fr",
  messages: fr,
  terms: { ...TERMS, sections: termsFromMessages(fr) },
  seller: LEGAL_INFO,
  booking: {
    reference: "LOC-ABC123",
    startAt: new Date("2032-03-01T05:00:00Z"),
    endAt: new Date("2032-03-03T06:00:00Z"), // 49 h: 3 days billed
    dailyRateCents: 4500,
    discountCents: 0,
    discountPercent: null,
    totalCents: 13500,
    depositCents: 80000,
    driverName: "Marie Payet",
    driverBirthDate: new Date("1990-05-17T00:00:00Z"),
    driverAddress: "1 rue de Paris, 97400 Saint-Denis, FR",
    driverLicenseNumber: "123456789012",
    driverIdNumber: "X4RTBPFW4",
    termsVersion: TERMS.version,
    termsAcceptedAt: new Date("2031-12-01T10:00:00Z"),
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
  agencyAddress: "5 allée des Serpentines, Saint-Denis",
  custom: { templateVersion: null, intro: "", closing: "", clauses: [] },
  ...overrides,
});

describe("buildContractContent", () => {
  it("freezes the booking with amounts in cents and instants as ISO strings", () => {
    const c = buildContractContent(input());
    expect(c.schema).toBe(9);
    // First page of the agency's CGL.
    expect(c.customer.phone).toBe("0692 00 00 00");
    expect(c.driver.idNumber).toBe("X4RTBPFW4");
    expect(c.places).toEqual({
      pickup: "5 allée des Serpentines, Saint-Denis",
      return: "5 allée des Serpentines, Saint-Denis",
      delivery: null,
    });
    expect(c.acceptance.recordedByStaff).toBe(false);
    expect(c.price.discount).toBeNull();
    expect(c.reference).toBe("LOC-ABC123");
    expect(c.period).toEqual({
      startAt: "2032-03-01T05:00:00.000Z",
      endAt: "2032-03-03T06:00:00.000Z",
      daysBilled: 3,
    });
    expect(c.price).toEqual({
      currency: "EUR",
      dailyRateCents: 4500,
      discount: null,
      delivery: null,
      options: [],
      totalCents: 13500,
      payment: "AT_COUNTER",
      depositCents: 80000,
      youngDriverDeposit: false,
      depositMethod: "CARD_HOLD_BEFORE_PICKUP",
    });
    expect(c.driver.birthDate).toBe("1990-05-17");
    expect(c.acceptance).toEqual({
      termsVersion: TERMS.version,
      termsAcceptedAt: "2031-12-01T10:00:00.000Z",
      recordedByStaff: false,
    });
    expect(c.terms.version).toBe(TERMS.version);
  });

  it("freezes the vehicle insurance, or null without a policy number", () => {
    expect(buildContractContent(input()).insurance).toEqual({
      insurerName: "Assureur Réunion",
      policyNumber: "FLT-2026-42",
      excessCents: 100_000,
    });
    const none = buildContractContent(
      input({
        insurance: { insurerName: null, insurancePolicyNumber: null, insuranceExcessCents: null },
      }),
    );
    expect(none.insurance).toBeNull();
  });

  it("keeps unknown seller details as null", () => {
    const c = buildContractContent(input({ seller: { ...LEGAL_INFO, companyName: "Locali SAS" } }));
    expect(c.seller.companyName).toBe("Locali SAS");
    expect(c.seller.address).toBe(LEGAL_INFO.address);
    expect(Object.keys(c.seller)).not.toContain("publicationDirector");
  });

  it("survives a JSON round trip unchanged (stored as Json)", () => {
    const c = buildContractContent(input());
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
    expect(parseContractContent(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });

  it.each([
    ["fr", fr],
    ["en", en],
  ] as const)("copies every section and paragraph of the %s terms as plain text", (locale, m) => {
    const c = buildContractContent(
      input({ locale, messages: m, terms: { ...TERMS, sections: termsFromMessages(m) } }),
    );
    expect(c.terms.title).toBe(m.Terms.title);
    expect(c.terms.sections.map((s) => s.key)).toEqual(Object.keys(m.Terms.sections));
    const paragraphs = c.terms.sections.flatMap((s) => s.paragraphs);
    const expected = Object.values(m.Terms.sections).flatMap(
      (s) => Object.keys(s).filter((k) => k !== "title").length,
    );
    expect(paragraphs).toHaveLength(expected.reduce((a, b) => a + b, 0));
    // Tags reduced to their text: "<privacy>privacy policy</privacy>" -> "privacy policy".
    for (const text of [...paragraphs, ...Object.values(c.notes)]) {
      expect(text).not.toMatch(/[<>{}]/);
      expect(text.length).toBeGreaterThan(0);
    }
    expect(c.terms.sections.find((s) => s.key === "object")?.paragraphs[0]).toBe(
      m.Terms.sections.object.p1,
    );
  });
});

describe("formatContractNumber", () => {
  it("pads to six digits, one series per year", () => {
    expect(formatContractNumber(2026, 1)).toBe("CTR-2026-000001");
    expect(formatContractNumber(2027, 123_456)).toBe("CTR-2027-123456");
  });
  it("refuses numbers outside the series", () => {
    expect(() => formatContractNumber(2026, 0)).toThrow(RangeError);
    expect(() => formatContractNumber(2026, 1_000_000)).toThrow(RangeError);
  });
});

describe("parseContractContent", () => {
  it("freezes the discount with its amount", () => {
    const base = input();
    const c = buildContractContent({
      ...base,
      booking: { ...base.booking, discountCents: 1350, discountPercent: 10, totalCents: 12150 },
    });
    expect(c.price.discount).toEqual({ percent: 10, amountCents: 1350 });
    expect(c.price.totalCents).toBe(12150);
  });
  it("says when the agency recorded the acceptance", () => {
    const base = input();
    const c = buildContractContent({
      ...base,
      booking: { ...base.booking, createdByStaffName: "Admin Locali" },
    });
    expect(c.acceptance.recordedByStaff).toBe(true);
    expect(JSON.stringify(c)).not.toContain("Admin Locali"); // staff names stay off the contract
    expect(acceptanceText(c.acceptance)).toBe("acceptedAtAgency");
  });
  it("says the customer accepts the terms by signing when the agency booked (D85)", () => {
    const base = input();
    const read = (booking: Partial<typeof base.booking>) =>
      acceptanceText(
        buildContractContent({ ...base, booking: { ...base.booking, ...booking } }).acceptance,
      );
    expect(read({ createdByStaffName: "Admin", termsAcceptedAt: null })).toBe("bySignature");
    expect(read({ termsAcceptedAt: null })).toBe("missing");
    expect(read({})).toBe("accepted");
  });
  it("still reads contracts frozen before discounts existed", () => {
    expect(parseContractContent({ schema: 1, reference: "LOC-OLD" })?.reference).toBe("LOC-OLD");
  });
  it("reads every schema from 1 to 9", () => {
    for (const schema of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(parseContractContent({ schema, reference: "LOC-OLD" })?.schema).toBe(schema);
    }
  });
  it("round-trips a schema 9 contract with its custom texts", () => {
    const c = buildContractContent(
      input({
        custom: {
          templateVersion: 3,
          intro: "  Bienvenue  ",
          closing: "",
          clauses: [{ title: "Animaux", text: "Interdits à bord." }],
        },
      }),
    );
    const back = parseContractContent(JSON.parse(JSON.stringify(c)));
    expect(back?.custom).toEqual({
      templateVersion: 3,
      intro: "Bienvenue",
      closing: null,
      clauses: [{ title: "Animaux", text: "Interdits à bord." }],
    });
  });
  it("refuses an unknown schema", () => {
    expect(parseContractContent({ schema: 99 })).toBeNull();
    expect(parseContractContent(null)).toBeNull();
  });
});
