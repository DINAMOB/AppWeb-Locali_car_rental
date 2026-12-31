import { createTranslator, type Locale, type Messages } from "next-intl";
import type { LegalInfo } from "./legal-info";
import { CURRENCY } from "./money";
import { optionTotalCents, type OptionUnit } from "./rental-options";
import {
  rentalDays,
  type FuelType,
  type Transmission,
  type VehicleCategory,
} from "./rental-search";
import { RENTAL_POLICY } from "./rental-policy";
import { stripTags, type TermsSection } from "./terms";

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
  /**
   * 2 added price.discount, 3 acceptance.recordedByStaff, 5 insurance, 6 customer.phone,
   * driver.idNumber and places (first page of the agency's CGL), 7 price.delivery (D38), 8
   * price.options (D47), 9 custom (D61: free texts and extra clauses of the document template).
   */
  schema: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  reference: string;
  /** null = not filled in yet in LEGAL_INFO (shown as "to be completed"). */
  seller: { [K in SellerField]: string | null };
  /** `phone` absent before schema 6; null when the profile had none. */
  customer: { name: string; email: string; phone?: string | null };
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
  /**
   * endAt and daysBilled null: a courtesy car lent without an end (SAV), the days and the price
   * are set at its reception (migration sav_open_end).
   */
  period: { startAt: string; endAt: string | null; daysBilled: number | null };
  price: {
    currency: typeof CURRENCY;
    dailyRateCents: number;
    /** Already taken off totalCents. Absent from schema 1 contracts; null without a discount. */
    discount?: { percent: number; amountCents: number } | null;
    /** Delivery and collection, already in totalCents (D38). Absent before schema 7. */
    delivery?: { feeCents: number; km: number | null } | null;
    /**
     * Options taken (D47), already in totalCents: days billed × their rate, never discounted.
     * Absent before schema 8. totalCents null: a courtesy car without an end (never has any).
     */
    /** unit absent (before D54): per day. */
    options?: {
      name: string;
      description: string;
      dailyRateCents: number;
      unit?: OptionUnit;
      totalCents: number;
    }[];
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
    /** Identity card or passport (CGL art. 1). Absent before schema 6. */
    idNumber?: string | null;
  };
  /**
   * Pick-up and return place (the agency, AGENCY.address), and the paid delivery option of the
   * CGL, which the site does not sell (null: "none"). A change of place is an amendment.
   * Absent before schema 6.
   */
  places?: { pickup: string | null; return: string | null; delivery: null };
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
    sections: { key: string; title: string; paragraphs: string[] }[];
  };
  /**
   * Free texts and extra clauses of the document template in force when the contract was made
   * (D61, /admin/documents), in the contract's language: frozen here so the signature covers
   * them. Absent before schema 9; texts null when empty.
   */
  custom?: ContractCustom;
  /** Conditions shown on the booking summary when the customer ordered (Booking namespace). */
  notes: { [K in (typeof NOTE_KEYS)[number]]: string };
};

export type ContractCustom = {
  /** DocumentTemplate.version copied; null = the built-in default (nothing published yet). */
  templateVersion: number | null;
  intro: string | null;
  closing: string | null;
  clauses: { title: string; text: string }[];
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
export const PLAIN_TAGS = Object.fromEntries(
  ["todo", "strong", "legal", "terms", "privacy", "profile", "cnil"].map((tag) => [
    tag,
    (chunks: string) => chunks,
  ]),
);

/** Values of the rental rules quoted by the notes (cancellation delay, fee, no-show). */
export const POLICY_VALUES = {
  hours: RENTAL_POLICY.cancellationNoticeHours,
  percent: RENTAL_POLICY.cancellationFeePercent,
  grace: RENTAL_POLICY.noShowGraceHours,
} as const;

export type ContractInput = {
  locale: Locale;
  /** messages/<locale>.json */
  messages: Messages;
  /** The terms in force, with the sections of this contract's language. */
  terms: { version: string; date: string; draft: boolean; sections: TermsSection[] };
  seller: LegalInfo;
  booking: {
    reference: string;
    startAt: Date;
    endAt: Date | null;
    dailyRateCents: number;
    discountCents: number;
    discountPercent: number | null;
    deliveryFeeCents?: number;
    deliveryKm?: number | null;
    /** Options taken (D47), BookingOption. */
    options?: { name: string; description: string; dailyRateCents: number; unit?: OptionUnit }[];
    totalCents: number;
    depositCents: number;
    youngDriver?: boolean;
    driverName: string | null;
    driverBirthDate: Date | null;
    driverAddress: string | null;
    driverLicenseNumber: string | null;
    driverIdNumber: string | null;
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
  customer: { name: string; email: string; phone: string | null };
  /** AGENCY.address when the booking is made. */
  agencyAddress: string | null;
  /** Delivery or collection elsewhere, typed by staff when booking (null: the agency). */
  places?: { pickup: string | null; dropoff: string | null };
  /** Texts and clauses of the document template in force, already in the contract's language. */
  custom: {
    templateVersion: number | null;
    intro: string;
    closing: string;
    clauses: { title: string; text: string }[];
  };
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

  // The text in force (edited from /admin/legal or the built-in one), tags reduced to text.
  const sections = input.terms.sections.map((s) => ({
    key: s.key,
    title: stripTags(s.title),
    paragraphs: s.paragraphs.map(stripTags),
  }));

  return {
    schema: 9,
    reference: booking.reference,
    seller: Object.fromEntries(
      SELLER_FIELDS.map((field) => [field, input.seller[field]]),
    ) as ContractContent["seller"],
    customer: {
      name: input.customer.name,
      email: input.customer.email,
      phone: input.customer.phone,
    },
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
      endAt: booking.endAt?.toISOString() ?? null,
      daysBilled: booking.endAt ? rentalDays(booking.startAt, booking.endAt) : null,
    },
    price: {
      currency: CURRENCY,
      dailyRateCents: booking.dailyRateCents,
      discount:
        booking.discountPercent === null
          ? null
          : { percent: booking.discountPercent, amountCents: booking.discountCents },
      delivery: booking.deliveryFeeCents
        ? { feeCents: booking.deliveryFeeCents, km: booking.deliveryKm ?? null }
        : null,
      options: (booking.options ?? []).map((o) => ({
        name: o.name,
        description: o.description,
        dailyRateCents: o.dailyRateCents,
        unit: o.unit ?? "DAY",
        totalCents: booking.endAt
          ? optionTotalCents(o, rentalDays(booking.startAt, booking.endAt))
          : 0,
      })),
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
      idNumber: booking.driverIdNumber,
    },
    places: {
      pickup: input.places?.pickup ?? input.agencyAddress,
      return: input.places?.dropoff ?? input.agencyAddress,
      delivery: null,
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
      sections,
    },
    custom: {
      templateVersion: input.custom.templateVersion,
      intro: input.custom.intro.trim() || null,
      closing: input.custom.closing.trim() || null,
      clauses: input.custom.clauses.map((c) => ({ title: c.title, text: c.text })),
    },
    notes: Object.fromEntries(
      NOTE_KEYS.map((key) => [key, tBooking.markup(key, { ...PLAIN_TAGS, ...POLICY_VALUES })]),
    ) as ContractContent["notes"],
  };
}

/** CTR-2026-000001: one gapless series per agency year (RentalContract.number). */
export function formatContractNumber(year: number, n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999_999)
    throw new RangeError("contract number out of range");
  return `CTR-${year}-${String(n).padStart(6, "0")}`;
}

/** Reads RentalContract.content back. Unknown schema = a newer app wrote it: refuse. */
export function parseContractContent(json: unknown): ContractContent | null {
  if (typeof json !== "object" || json === null) return null;
  const { schema } = json as { schema?: unknown };
  return schema === 1 ||
    schema === 2 ||
    schema === 3 ||
    schema === 4 ||
    schema === 5 ||
    schema === 6 ||
    schema === 7 ||
    schema === 8 ||
    schema === 9
    ? (json as ContractContent)
    : null;
}

/** How the customer accepted the terms: message key under Contract.acceptance. */
export function acceptanceText(a: ContractContent["acceptance"]) {
  // Taken by the agency without a box (D85): the signature of the contract is the acceptance.
  if (a.termsVersion && !a.termsAcceptedAt && a.recordedByStaff) return "bySignature";
  if (!a.termsVersion || !a.termsAcceptedAt) return "missing";
  return a.recordedByStaff ? "acceptedAtAgency" : "accepted";
}
