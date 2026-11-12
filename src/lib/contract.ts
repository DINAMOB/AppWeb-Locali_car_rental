import { createTranslator, type Locale, type Messages } from "next-intl";
import type { LEGAL_INFO } from "./legal-info";
import { CURRENCY } from "./money";
import {
  rentalDays,
  type FuelType,
  type Transmission,
  type VehicleCategory,
} from "./rental-search";
import type { TERMS } from "./terms";

/**
 * Rental contract frozen at booking time (RentalContract.content), see docs/legal.md
 * section 4: a contract concluded online for 120 EUR or more is kept 10 years and stays
 * accessible to the customer (C. conso L213-1, D213-1). Everything the customer agreed to is
 * copied here, including the full text of the terms in their language, so that changing the
 * terms, the vehicle, the profile or the translations later never changes a past contract.
 *
 * JSON-safe on purpose: amounts in cents, instants as ISO 8601 strings (UTC), dates without
 * time as "YYYY-MM-DD". `schema` is bumped when the shape changes; the page must keep
 * rendering every past schema (a contract is never rewritten).
 */
export type ContractContent = {
  /** 2 added price.discount, 3 acceptance.recordedByStaff, 5 insurance. */
  schema: 1 | 2 | 3 | 4 | 5;
  reference: string;
  /** null = not filled in yet in LEGAL_INFO (shown as "to be completed"). */
  seller: { [K in SellerField]: string | null };
  customer: { name: string; email: string };
  vehicle: {
    brand: string;
    model: string;
    year: number;
    plate: string;
    category: VehicleCategory;
    fuel: FuelType;
    transmission: Transmission;
    seats: number;
  };
  /**
   * Third-party liability insurance of the vehicle (docs/legal.md section 5). Absent before
   * schema 5; null when the vehicle had no policy filled in.
   */
  insurance?: {
    insurerName: string | null;
    policyNumber: string;
    excessCents: number | null;
  } | null;
  /** Instants in UTC; shown in the agency time zone. */
  period: { startAt: string; endAt: string; daysBilled: number };
  price: {
    currency: typeof CURRENCY;
    dailyRateCents: number;
    /** Already taken off totalCents. Absent from schema 1 contracts; null without a discount. */
    discount?: { percent: number; amountCents: number } | null;
    totalCents: number;
    /** The total is paid at the agency counter (no online payment yet). */
    payment: "AT_COUNTER";
    depositCents: number;
    /** Raised because the driver is young. Absent before schema 4. */
    youngDriverDeposit?: boolean;
    /**
     * Deposit not charged. Before schema 4: held at the counter, at handover. Since: held on the
     * card online before pick-up, or at the counter when staff allows it.
     */
    depositMethod: "CARD_HOLD_AT_HANDOVER" | "CARD_HOLD_BEFORE_PICKUP";
  };
  /** Copied from the booking (Booking.driver*). null only if the profile lacked it. */
  driver: {
    name: string | null;
    birthDate: string | null;
    address: string | null;
    licenseNumber: string | null;
  };
  acceptance: {
    termsVersion: string | null;
    termsAcceptedAt: string | null;
    /** Taken by the agency (counter, phone) rather than ticked online. Absent before schema 3. */
    recordedByStaff?: boolean;
  };
  /** Full text of the terms (CGL) as displayed on /terms, links and markup reduced to text. */
  terms: {
    version: string;
    date: string;
    draft: boolean;
    title: string;
    /** Provisional-text warning, when `draft`. */
    draftNotice: string | null;
    sections: { key: string; title: string; paragraphs: string[] }[];
  };
  /** Conditions shown on the booking summary when the customer ordered (Booking namespace). */
  notes: { [K in (typeof NOTE_KEYS)[number]]: string };
};

type SellerField =
  | "companyName"
  | "legalForm"
  | "address"
  | "registration"
  | "vatNumber"
  | "email"
  | "phone"
  | "mediatorName"
  | "mediatorWebsite";

const SELLER_FIELDS = [
  "companyName",
  "legalForm",
  "address",
  "registration",
  "vatNumber",
  "email",
  "phone",
  "mediatorName",
  "mediatorWebsite",
] as const satisfies readonly SellerField[];

const NOTE_KEYS = [
  "totalNote",
  "depositNote",
  "paymentNote",
  "cancellationNote",
  "noWithdrawal",
] as const;

/** Rich-text tags of the legal texts (legalTags in legal-page.tsx), reduced to their text. */
const PLAIN_TAGS = Object.fromEntries(
  ["todo", "strong", "legal", "terms", "privacy", "profile", "cnil"].map((tag) => [
    tag,
    (chunks: string) => chunks,
  ]),
);

export type ContractInput = {
  locale: Locale;
  /** messages/<locale>.json */
  messages: Messages;
  terms: typeof TERMS;
  seller: typeof LEGAL_INFO;
  booking: {
    reference: string;
    startAt: Date;
    endAt: Date;
    dailyRateCents: number;
    discountCents: number;
    discountPercent: number | null;
    totalCents: number;
    depositCents: number;
    youngDriver?: boolean;
    driverName: string | null;
    driverBirthDate: Date | null;
    driverAddress: string | null;
    driverLicenseNumber: string | null;
    termsVersion: string | null;
    termsAcceptedAt: Date | null;
    createdByStaffName: string | null;
  };
  vehicle: ContractContent["vehicle"];
  /** Vehicle.insurance* when the booking is made. */
  insurance: {
    insurerName: string | null;
    insurancePolicyNumber: string | null;
    insuranceExcessCents: number | null;
  };
  customer: ContractContent["customer"];
};

/** Freezes a booking into a contract. Pure: the caller loads the data and the messages. */
export function buildContractContent(input: ContractInput): ContractContent {
  const { locale, messages, booking } = input;
  // A missing key or tag must fail the booking, not archive a contract with a hole in it.
  const onError = (error: Error) => {
    throw error;
  };
  const tTerms = createTranslator({ locale, messages, namespace: "Terms", onError });
  const tBooking = createTranslator({ locale, messages, namespace: "Booking", onError });
  type TermsKey = Parameters<typeof tTerms.markup>[0];

  const sections = Object.entries(messages.Terms.sections).map(([key, section]) => ({
    key,
    title: tTerms.markup(`sections.${key}.title` as TermsKey, PLAIN_TAGS),
    paragraphs: Object.keys(section)
      .filter((p) => /^p\d+$/.test(p))
      .map((p) => tTerms.markup(`sections.${key}.${p}` as TermsKey, PLAIN_TAGS)),
  }));

  return {
    schema: 5,
    reference: booking.reference,
    seller: Object.fromEntries(
      SELLER_FIELDS.map((field) => [field, input.seller[field]]),
    ) as ContractContent["seller"],
    customer: { name: input.customer.name, email: input.customer.email },
    vehicle: { ...input.vehicle },
    insurance: input.insurance.insurancePolicyNumber
      ? {
          insurerName: input.insurance.insurerName,
          policyNumber: input.insurance.insurancePolicyNumber,
          excessCents: input.insurance.insuranceExcessCents,
        }
      : null,
    period: {
      startAt: booking.startAt.toISOString(),
      endAt: booking.endAt.toISOString(),
      daysBilled: rentalDays(booking.startAt, booking.endAt),
    },
    price: {
      currency: CURRENCY,
      dailyRateCents: booking.dailyRateCents,
      discount:
        booking.discountPercent === null
          ? null
          : { percent: booking.discountPercent, amountCents: booking.discountCents },
      totalCents: booking.totalCents,
      payment: "AT_COUNTER",
      depositCents: booking.depositCents,
      youngDriverDeposit: booking.youngDriver ?? false,
      depositMethod: "CARD_HOLD_BEFORE_PICKUP",
    },
    driver: {
      name: booking.driverName,
      // @db.Date: midnight UTC, the calendar day is the UTC date.
      birthDate: booking.driverBirthDate?.toISOString().slice(0, 10) ?? null,
      address: booking.driverAddress,
      licenseNumber: booking.driverLicenseNumber,
    },
    acceptance: {
      termsVersion: booking.termsVersion,
      termsAcceptedAt: booking.termsAcceptedAt?.toISOString() ?? null,
      recordedByStaff: booking.createdByStaffName !== null,
    },
    terms: {
      version: input.terms.version,
      date: input.terms.date,
      draft: input.terms.draft,
      title: tTerms("title"),
      draftNotice: input.terms.draft ? tTerms("draft") : null,
      sections,
    },
    notes: Object.fromEntries(
      NOTE_KEYS.map((key) => [key, tBooking.markup(key, PLAIN_TAGS)]),
    ) as ContractContent["notes"],
  };
}

/** Reads RentalContract.content back. Unknown schema = a newer app wrote it: refuse. */
export function parseContractContent(json: unknown): ContractContent | null {
  if (typeof json !== "object" || json === null) return null;
  const { schema } = json as { schema?: unknown };
  return schema === 1 || schema === 2 || schema === 3 || schema === 4 || schema === 5
    ? (json as ContractContent)
    : null;
}
