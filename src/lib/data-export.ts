// Customer data export (GDPR art. 15 access and art. 20 portability), downloaded from
// /account/profile. Pure: the server loads the rows (src/server/data-export.ts), this shapes them.
//
// What is left out on purpose:
// - secrets: password hash, session tokens, 2FA secrets, OAuth tokens;
// - internal ids (database uuids, Stripe ids): meaningless outside Locali;
// - staff names (who recorded a payment, who took the booking): another person's data.

export const DATA_EXPORT_VERSION = 1;

/** A @db.Date column (midnight UTC) as YYYY-MM-DD. */
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const instant = (d: Date | null) => d?.toISOString() ?? null;

export type DataExportSource = {
  user: {
    name: string;
    email: string;
    emailVerified: boolean;
    phone: string | null;
    locale: string;
    role: string;
    twoFactorEnabled: boolean;
    offersOptInAt: Date | null;
    deletionScheduledAt: Date | null;
    birthDate: Date | null;
    addressLine: string | null;
    postalCode: string | null;
    city: string | null;
    country: string | null;
    licenseNumber: string | null;
    idDocumentNumber: string | null;
    licenseIssuedOn: Date | null;
    licenseExpiresOn: Date | null;
    licenseVerifiedAt: Date | null;
    createdAt: Date;
  };
  /** Sign-in methods: "credential" (password) or a provider such as "google". */
  accounts: { providerId: string; createdAt: Date }[];
  /** Passkeys: the name given and when. The key itself (public key, id) is not personal data. */
  passkeys?: { name: string | null; createdAt: Date | null }[];
  /** Licence scanned at the counter, waiting for its check: when and how many pages. */
  licenseScans?: { createdAt: Date; pageCount: number }[];
  /** Emails sent to the customer (D60): model, when, outcome. Never the content. */
  emails?: { createdAt: Date; template: string; status: string }[];
  sessions: {
    createdAt: Date;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
  }[];
  bookings: {
    reference: string;
    status: string;
    startAt: Date;
    endAt: Date | null;
    vehicle: { brand: string; model: string; plate: string };
    /** Courtesy car (SAV): price and invoice are the partner's, left out (D76). */
    billedToPartner?: boolean;
    dailyRateCents: number;
    discountPercent: number | null;
    discountCents: number;
    /** Options taken (D47): name and rate per day as agreed. */
    options: { name: string; dailyRateCents: number; unit: "DAY" | "RENTAL" }[];
    totalCents: number;
    depositCents: number;
    depositStatus: string;
    depositCapturedCents: number | null;
    youngDriver: boolean;
    driverName: string | null;
    driverBirthDate: Date | null;
    driverAddress: string | null;
    driverLicenseNumber: string | null;
    flightNumber?: string | null;
    customerNote?: string | null;
    termsVersion: string | null;
    termsAcceptedAt: Date | null;
    cancelledAt: Date | null;
    cancelReason: string | null;
    cancelNote: string | null;
    createdAt: Date;
    rating: { stars: number } | null;
    payments: { method: string; amountCents: number; paidAt: Date }[];
    invoices: { number: string; kind: string; issuedAt: Date; totalCents: number }[];
    /** Paper documents of the booking scanned at the counter (contract, invoice). */
    scans?: { kind: string; createdAt: Date; pageCount: number }[];
    extensions: {
      status: string;
      previousEndAt: Date;
      newEndAt: Date;
      extraCents: number;
      createdAt: Date;
    }[];
    discountRequests: { status: string; percent: number; createdAt: Date }[];
    cancellationRequests: {
      status: string;
      message: string | null;
      createdAt: Date;
      decidedAt: Date | null;
    }[];
    inspections: {
      kind: string;
      mileageKm: number | null;
      fuelEighths: number | null;
      notes: string | null;
      createdAt: Date;
      _count: { photos: number };
      signatures: { signerName: string; signedAt: Date; ipAddress: string | null }[];
      damages: { part: string | null; location: string; description: string; severity: string }[];
    }[];
    contract: {
      number: string;
      locale: string;
      createdAt: Date;
      content: unknown;
      signatures: { role: string; signerName: string; signedAt: Date; ipAddress: string | null }[];
      amendments: { number: number; createdAt: Date; content: unknown }[];
    } | null;
  }[];
};

export function buildDataExport(source: DataExportSource, now: Date) {
  const { user } = source;
  return {
    format: "locali-data-export",
    version: DATA_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    currency: "EUR",
    note: "Amounts in cents. Instants in UTC (ISO 8601), calendar days as YYYY-MM-DD.",
    profile: {
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      phone: user.phone,
      locale: user.locale,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled,
      offersNewsletterSince: instant(user.offersOptInAt),
      deletionScheduledFor: instant(user.deletionScheduledAt),
      createdAt: instant(user.createdAt),
    },
    driver: {
      birthDate: day(user.birthDate),
      address: {
        line: user.addressLine,
        postalCode: user.postalCode,
        city: user.city,
        country: user.country,
      },
      licence: {
        number: user.licenseNumber,
        identityDocumentNumber: user.idDocumentNumber,
        issuedOn: day(user.licenseIssuedOn),
        expiresOn: day(user.licenseExpiresOn),
        verifiedAt: instant(user.licenseVerifiedAt),
      },
    },
    signInMethods: source.accounts.map((a) => ({
      provider: a.providerId,
      since: instant(a.createdAt),
    })),
    passkeys: (source.passkeys ?? []).map((p) => ({
      name: p.name,
      addedAt: p.createdAt && instant(p.createdAt),
    })),
    sessions: source.sessions.map((s) => ({
      createdAt: instant(s.createdAt),
      expiresAt: instant(s.expiresAt),
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
    })),
    emails: (source.emails ?? []).map((e) => ({
      at: instant(e.createdAt),
      email: e.template,
      status: e.status,
    })),
    // The scanned files themselves are given at the agency on request (docs/legal.md section 3).
    scannedLicence: (source.licenseScans ?? []).map((s) => ({
      at: instant(s.createdAt),
      pages: s.pageCount,
    })),
    bookings: source.bookings.map((b) => ({
      reference: b.reference,
      status: b.status,
      startAt: instant(b.startAt),
      endAt: b.endAt && instant(b.endAt),
      vehicle: b.vehicle,
      price: b.billedToPartner
        ? null
        : {
            dailyRateCents: b.dailyRateCents,
            discountPercent: b.discountPercent,
            discountCents: b.discountCents,
            options: b.options,
            totalCents: b.totalCents,
          },
      deposit: {
        amountCents: b.depositCents,
        status: b.depositStatus,
        keptCents: b.depositCapturedCents,
        youngDriver: b.youngDriver,
      },
      driver: {
        name: b.driverName,
        birthDate: day(b.driverBirthDate),
        address: b.driverAddress,
        licenceNumber: b.driverLicenseNumber,
      },
      flightNumber: b.flightNumber ?? null,
      customerNote: b.customerNote ?? null,
      terms: { version: b.termsVersion, acceptedAt: instant(b.termsAcceptedAt) },
      cancellation: b.cancelledAt
        ? { at: instant(b.cancelledAt), reason: b.cancelReason, note: b.cancelNote }
        : null,
      createdAt: instant(b.createdAt),
      rating: b.rating?.stars ?? null,
      payments: b.payments.map((p) => ({
        method: p.method,
        amountCents: p.amountCents,
        paidAt: instant(p.paidAt),
      })),
      invoices: (b.billedToPartner ? [] : b.invoices).map((i) => ({
        number: i.number,
        kind: i.kind,
        issuedAt: instant(i.issuedAt),
        totalCents: i.totalCents,
      })),
      scannedDocuments: (b.scans ?? []).map((s) => ({
        kind: s.kind,
        at: instant(s.createdAt),
        pages: s.pageCount,
      })),
      extensions: b.extensions.map((e) => ({
        status: e.status,
        previousEndAt: instant(e.previousEndAt),
        newEndAt: instant(e.newEndAt),
        extraCents: e.extraCents,
        askedAt: instant(e.createdAt),
      })),
      discountRequests: b.discountRequests.map((r) => ({
        status: r.status,
        percent: r.percent,
        askedAt: instant(r.createdAt),
      })),
      cancellationRequests: b.cancellationRequests.map((r) => ({
        status: r.status,
        message: r.message,
        askedAt: instant(r.createdAt),
        answeredAt: r.decidedAt ? instant(r.decidedAt) : null,
      })),
      conditionReports: b.inspections.map((i) => ({
        kind: i.kind,
        mileageKm: i.mileageKm,
        fuelEighths: i.fuelEighths,
        notes: i.notes,
        at: instant(i.createdAt),
        photos: i._count.photos,
        damages: i.damages,
        signatures: i.signatures.map((s) => ({
          name: s.signerName,
          at: instant(s.signedAt),
          ipAddress: s.ipAddress,
        })),
      })),
      contract: b.contract && {
        number: b.contract.number,
        language: b.contract.locale,
        issuedAt: instant(b.contract.createdAt),
        // Customer signatures only: the agency signer is a member of staff.
        signatures: b.contract.signatures
          .filter((s) => s.role === "CUSTOMER")
          .map((s) => ({ name: s.signerName, at: instant(s.signedAt), ipAddress: s.ipAddress })),
        content: b.contract.content,
        amendments: b.contract.amendments.map((a) => ({
          number: a.number,
          at: instant(a.createdAt),
          content: a.content,
        })),
      },
    })),
  };
}
