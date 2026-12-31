import { describe, expect, it } from "vitest";
import { buildDataExport, type DataExportSource } from "./data-export";

const at = (iso: string) => new Date(iso);

const source: DataExportSource = {
  user: {
    name: "Marie Payet",
    email: "marie@example.com",
    emailVerified: true,
    phone: "0692000000",
    locale: "fr",
    role: "CLIENT",
    twoFactorEnabled: false,
    offersOptInAt: null,
    deletionScheduledAt: null,
    birthDate: at("1990-05-17T00:00:00Z"),
    addressLine: "1 rue de Paris",
    postalCode: "97400",
    city: "Saint-Denis",
    country: "FR",
    licenseNumber: "123456789012",
    idDocumentNumber: "X4RTBPFW4",
    licenseIssuedOn: at("2010-01-04T00:00:00Z"),
    licenseExpiresOn: null,
    licenseVerifiedAt: at("2026-10-01T08:00:00Z"),
    createdAt: at("2026-09-01T08:00:00Z"),
  },
  accounts: [{ providerId: "credential", createdAt: at("2026-09-01T08:00:00Z") }],
  sessions: [],
  bookings: [
    {
      reference: "LOC-ABC123",
      status: "COMPLETED",
      startAt: at("2026-10-10T05:00:00Z"),
      endAt: at("2026-10-12T05:00:00Z"),
      vehicle: { brand: "Renault", model: "Clio", plate: "GA-123-AA" },
      dailyRateCents: 3500,
      discountPercent: null,
      discountCents: 0,
      options: [],
      totalCents: 7000,
      depositCents: 80000,
      depositStatus: "RELEASED",
      depositCapturedCents: null,
      youngDriver: false,
      driverName: "Marie Payet",
      driverBirthDate: at("1990-05-17T00:00:00Z"),
      driverAddress: "1 rue de Paris, 97400 Saint-Denis",
      driverLicenseNumber: "123456789012",
      termsVersion: "2026-10",
      termsAcceptedAt: at("2026-10-01T09:00:00Z"),
      cancelledAt: null,
      cancelReason: null,
      cancelNote: null,
      createdAt: at("2026-10-01T09:00:00Z"),
      rating: { stars: 5 },
      payments: [{ method: "CARD", amountCents: 7000, paidAt: at("2026-10-10T05:10:00Z") }],
      invoices: [
        {
          number: "F-2026-000001",
          kind: "INVOICE",
          issuedAt: at("2026-10-10T05:10:00Z"),
          totalCents: 7000,
        },
      ],
      extensions: [],
      discountRequests: [],
      cancellationRequests: [],
      inspections: [
        {
          kind: "PICKUP",
          mileageKm: 12000,
          fuelEighths: 8,
          notes: null,
          createdAt: at("2026-10-10T05:15:00Z"),
          _count: { photos: 4 },
          signatures: [
            {
              signerName: "Marie Dupont",
              signedAt: at("2026-10-10T05:14:00Z"),
              ipAddress: "192.0.2.1",
            },
          ],
          damages: [],
        },
      ],
      contract: {
        number: "CTR-2026-000001",
        amendments: [],
        locale: "fr",
        createdAt: at("2026-10-01T09:00:00Z"),
        content: { schema: 5, reference: "LOC-ABC123" },
        signatures: [
          {
            role: "CUSTOMER",
            signerName: "Marie Payet",
            signedAt: at("2026-10-02T10:00:00Z"),
            ipAddress: "203.0.113.5",
          },
          {
            role: "AGENCY",
            signerName: "Paul Agent",
            signedAt: at("2026-10-02T11:00:00Z"),
            ipAddress: "198.51.100.1",
          },
        ],
      },
    },
  ],
};

describe("buildDataExport", () => {
  const data = buildDataExport(source, at("2026-11-12T10:00:00Z"));

  it("writes calendar days as days and instants in UTC", () => {
    expect(data.exportedAt).toBe("2026-11-12T10:00:00.000Z");
    expect(data.driver.birthDate).toBe("1990-05-17");
    expect(data.driver.licence.issuedOn).toBe("2010-01-04");
    expect(data.bookings[0].startAt).toBe("2026-10-10T05:00:00.000Z");
  });

  it("leaves out the price and the invoice of a courtesy car, the partner's (D76)", () => {
    const bookings = source.bookings.map((b) => ({ ...b, billedToPartner: true }));
    const [loan] = buildDataExport({ ...source, bookings }, at("2026-11-12T10:00:00Z")).bookings;
    expect(loan).toMatchObject({ reference: "LOC-ABC123", price: null, invoices: [] });
  });

  it("gives the customer their own data, licence included", () => {
    expect(data.profile.email).toBe("marie@example.com");
    expect(data.driver.licence.number).toBe("123456789012");
    expect(data.bookings[0].invoices[0].number).toBe("F-2026-000001");
    expect(data.bookings[0].conditionReports[0].photos).toBe(4);
    expect(data.bookings[0].conditionReports[0].signatures).toMatchObject([
      { name: "Marie Dupont", ipAddress: "192.0.2.1" },
    ]);
  });

  it("lists scanned documents without staff names or files", () => {
    const withScans = buildDataExport(
      {
        ...source,
        licenseScans: [{ createdAt: at("2026-10-01T08:00:00Z"), pageCount: 2 }],
        bookings: [
          {
            ...source.bookings[0],
            scans: [
              { kind: "SIGNED_CONTRACT", createdAt: at("2026-10-10T06:00:00Z"), pageCount: 3 },
            ],
          },
        ],
      },
      at("2026-11-12T10:00:00Z"),
    );
    expect(withScans.scannedLicence).toEqual([{ at: "2026-10-01T08:00:00.000Z", pages: 2 }]);
    expect(withScans.bookings[0].scannedDocuments).toEqual([
      { kind: "SIGNED_CONTRACT", at: "2026-10-10T06:00:00.000Z", pages: 3 },
    ]);
  });

  it("leaves out staff names and the agency signature", () => {
    const json = JSON.stringify(data);
    expect(json).not.toContain("Paul Agent");
    expect(json).not.toContain("198.51.100.1");
    expect(data.bookings[0].contract?.signatures).toEqual([
      { name: "Marie Payet", at: "2026-10-02T10:00:00.000Z", ipAddress: "203.0.113.5" },
    ]);
  });
});
