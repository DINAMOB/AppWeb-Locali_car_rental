// Audit log of staff actions and personal data consultations (docs/legal.md sections 3 and 4).
// Pure: action keys, the vehicle "changed fields" diff and the /admin/audit filter parser,
// usable in Server Components, Server Actions and tests. Writes: src/server/audit.ts.

import { z } from "zod";
import { agencyDateTime } from "./rental-search";

/** Every logged action. Also translation keys (messages/*.json, Audit.actions). */
export const AUDIT_ACTIONS = [
  "vehicle.create",
  "vehicle.update",
  "vehicle.release",
  "vehicle.hold",
  "vehicle.delete",
  "vehicle.retire",
  "vehicle.restore",
  "option.create",
  "option.update",
  "option.enable",
  "option.disable",
  "appointment.create",
  "appointment.delete",
  "appointment.end",
  "appointment.update",
  "incident.report",
  "incident.update",
  "inspection.pickup",
  "inspection.return",
  "inspection.signOnSite",
  "inspection.mileage",
  "damage.report",
  "repair.log",
  "discount.create",
  "discount.update",
  "discount.approve",
  "discount.reject",
  "discount.announce",
  "booking.create",
  "user.create",
  "driver.update",
  "booking.confirm",
  "booking.payment",
  "booking.balance",
  "booking.chargeAdd",
  "booking.chargeRemove",
  "booking.reschedule",
  "booking.changeVehicle",
  "invoice.correct",
  "booking.depositOnSite",
  "booking.depositRelease",
  "booking.depositCapture",
  "contract.sign",
  "contract.signOnSite",
  "booking.partnerOrder",
  "booking.approve",
  "contract.link",
  "contract.amend",
  "extension.create",
  "extension.approve",
  "extension.reject",
  "extension.payment",
  "booking.cancel",
  "license.verify",
  "license.reject",
  "user.role",
  "user.permissions",
  "user.identity",
  "user.delete",
  "user.deletionScheduled",
  "user.deletionCancelled",
  "user.passwordReset",
  "user.twoFactorReset",
  "user.twoFactorOptional",
  "user.specialGrant",
  "booking.delete",
  "user.sessionsRevoked",
  "license.view",
  "user.view",
  "driver.lookup",
  "contract.view",
  "invoice.view",
  "invoice.export",
  "terms.publish",
  "documents.publish",
  "documents.resend",
  "documents.pdf",
  "legal.update",
  "partner.update",
  "site.maintenance",
  "site.agencySignature",
  "site.delivery",
  "site.returnFees",
  "site.message",
  "site.theme",
  "staffRole.create",
  "staffRole.update",
  "staffRole.delete",
  "cancellation.reject",
  "scan.create",
  "scan.delete",
  "email.update",
  "calendar.request",
  "calendar.share",
  "calendar.unshare",
  "calendar.refuse",
  "testData.mark",
  "testData.unmark",
  "testData.purge",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** What the line is about. "licenses" and "invoices" are lists (no targetId). */
export const AUDIT_TARGETS = [
  "discount",
  "vehicle",
  "booking",
  "user",
  "invoice",
  "licenses",
  "invoices",
  "terms",
  "legal",
  "site",
  "staffRole",
  "partner",
  "option",
  "documentTemplate",
] as const;
export type AuditTargetType = (typeof AUDIT_TARGETS)[number];

/**
 * Small, flat JSON: field names, reason keys, references, counts, dates. Never a licence
 * number, an address or a free-text staff note (the AuditLog.details rule).
 */
export type AuditDetails = Record<string, string | number | boolean | null | string[]>;

/** Back office page of the target, when there is one. */
export function auditTargetHref(targetType: string, targetId: string | null): string | null {
  if (!targetId) return null;
  switch (targetType) {
    case "vehicle":
      return `/admin/vehicles/${targetId}`;
    case "booking":
      return `/admin/bookings/${targetId}`;
    case "invoice":
      return `/admin/invoices/${targetId}`;
    case "discount":
      return "/admin/discounts"; // no page per discount: the list
    case "option":
      return "/admin/vehicles/options"; // catalogue option: the catalogue page
    case "user":
      return `/admin/users/${targetId}`; // a customer's page (staff: shown in the team tab)
    default:
      return null;
  }
}

const sameValue = (a: unknown, b: unknown) =>
  a instanceof Date || b instanceof Date
    ? (a as Date | null)?.getTime?.() === (b as Date | null)?.getTime?.()
    : a === b;

/** Names of the fields of `next` whose value differs from `before`. Values are not returned. */
export function changedFields<T extends Record<string, unknown>>(
  before: Partial<Record<keyof T, unknown>>,
  next: T,
): (keyof T & string)[] {
  return (Object.keys(next) as (keyof T & string)[]).filter((k) => !sameValue(before[k], next[k]));
}

export type AuditFilter = {
  from?: Date;
  /** Exclusive: agency midnight after the "to" day. */
  to?: Date;
  action?: AuditAction;
  actorId?: string;
  cursor?: string;
};

/** Raw query values, echoed back in the filter form. */
export type AuditFilterValues = { from: string; to: string; action: string; actor: string };

const text = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const isUuid = (v: string) => z.uuid().safeParse(v).success;
const DAY_MS = 86_400_000;

/**
 * /admin/audit?from=YYYY-MM-DD&to=YYYY-MM-DD&action=…&actor=<uuid>&cursor=<uuid>. Dates are
 * agency days, both included. Anything invalid is ignored (the list then shows more, never
 * an error page).
 */
export function parseAuditFilter(query: Record<string, string | string[] | undefined>): {
  filter: AuditFilter;
  values: AuditFilterValues;
} {
  const values = {
    from: text(query.from),
    to: text(query.to),
    action: text(query.action),
    actor: text(query.actor),
  };
  const from = agencyDateTime(values.from, "00:00") ?? undefined;
  const toDay = agencyDateTime(values.to, "00:00");
  const cursor = text(query.cursor);
  return {
    filter: {
      from,
      to: toDay ? new Date(toDay.getTime() + DAY_MS) : undefined,
      action: (AUDIT_ACTIONS as readonly string[]).includes(values.action)
        ? (values.action as AuditAction)
        : undefined,
      actorId: isUuid(values.actor) ? values.actor : undefined,
      cursor: isUuid(cursor) ? cursor : undefined,
    },
    values,
  };
}

/** "/admin/audit?…" with the same filters; with a cursor for the next page, none for the first. */
export function auditPageHref(values: AuditFilterValues, cursor?: string): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) params.set(k, v);
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}
