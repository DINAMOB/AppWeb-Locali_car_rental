import { createHash, timingSafeEqual } from "node:crypto";
import { agencyDateTime, AGENCY_UTC_OFFSET } from "./rental-search";

/**
 * How long personal data is kept (docs/legal.md section 4), applied by the scheduled purge
 * (src/server/retention.ts) and stated in the privacy policy (messages/*.json, "Privacy").
 * Durations marked "proposition" in docs/legal.md are to be confirmed by the lawyer: change
 * them here, and the privacy policy with them.
 */
export const RETENTION = {
  /** Staff action log (AuditLog). CNIL logging recommendation: 6 months to 1 year. */
  auditLogYears: 1,
  /** Log of the emails sent (EmailLog, D60): enough to answer "did I get it?" on a past rental. */
  emailLogYears: 1,
  /**
   * Licence scan (ScannedDocument LICENSE): deleted when the licence is verified or rejected;
   * this catches one left behind (docs/legal.md: "quelques jours au plus").
   */
  licenseScanDays: 7,
  /** Licence data, after the end of the customer's last rental (proposition). */
  licenseAfterRentalYears: 1,
  /** Customer account without sign-in or booking (proposition). */
  inactiveAccountYears: 3,
  /** Condition reports (inspections, damage found there, photos), after the end of the rental. */
  conditionReportYears: 5,
  /** Rental contract, after the end of the rental (C. conso L213-1, D213-1). */
  contractYears: 10,
  /**
   * Invoices and credit notes: 10 years from the close of the financial year they belong to
   * (Code de commerce L123-22). Financial year assumed to be the calendar year.
   */
  invoiceYears: 10,
} as const;

/** Rows handled per query by the purge, so a large table never makes one huge statement. */
export const RETENTION_BATCH_SIZE = 500;

/**
 * Same instant, `years` calendar years earlier. 29 February goes back to 28 February: the
 * cutoff is never later than a full number of years, so data is never purged early.
 */
export function yearsBefore(now: Date, years: number): Date {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  if (d.getUTCDate() !== now.getUTCDate()) d.setUTCDate(0); // rolled over to 1 March
  return d;
}

/** Calendar year at the agency (La Réunion) at this instant. */
function agencyYear(now: Date): number {
  const hours = Number(AGENCY_UTC_OFFSET.slice(0, 3));
  return new Date(now.getTime() + hours * 3_600_000).getUTCFullYear();
}

export type RetentionCutoffs = {
  /** Sessions and verification tokens that expired before this instant. */
  expired: Date;
  /** Audit log rows created before. */
  auditLog: Date;
  /** Email log rows created before. */
  emailLog: Date;
  /** Licence scans made before. */
  licenseScans: Date;
  /** Licence data of rentals that ended before. */
  license: Date;
  /** Last activity before: the account is inactive. */
  inactiveAccount: Date;
  /** Condition reports of rentals that ended before. */
  conditionReports: Date;
  /** Contracts of rentals that ended before. */
  contracts: Date;
  /** Invoices issued before (start of an agency calendar year). */
  invoices: Date;
};

/** Everything dated strictly before its cutoff has passed its retention period. */
export function retentionCutoffs(now: Date): RetentionCutoffs {
  const invoiceYear = agencyYear(now) - RETENTION.invoiceYears;
  return {
    expired: now,
    auditLog: yearsBefore(now, RETENTION.auditLogYears),
    emailLog: yearsBefore(now, RETENTION.emailLogYears),
    licenseScans: new Date(now.getTime() - RETENTION.licenseScanDays * 86_400_000),
    license: yearsBefore(now, RETENTION.licenseAfterRentalYears),
    inactiveAccount: yearsBefore(now, RETENTION.inactiveAccountYears),
    conditionReports: yearsBefore(now, RETENTION.conditionReportYears),
    contracts: yearsBefore(now, RETENTION.contractYears),
    // Invoice issued in year Y: financial year closes on 31 December Y, kept until the end
    // of Y + 10, so everything issued before 1 January (current year - 10) can go.
    invoices: agencyDateTime(`${String(invoiceYear).padStart(4, "0")}-01-01`, "00:00")!,
  };
}

export type CronAuthorization = "unconfigured" | "unauthorized" | "ok";

/**
 * Checks `Authorization: Bearer <secret>` of a scheduler call. No secret configured refuses
 * everything. Both sides are hashed first: equal-length buffers for timingSafeEqual, so the
 * comparison time reveals neither the secret nor its length.
 */
export function checkCronAuthorization(
  header: string | null,
  secret: string | undefined,
): CronAuthorization {
  if (!secret) return "unconfigured";
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return "unauthorized";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(match[1]), digest(secret)) ? "ok" : "unauthorized";
}
