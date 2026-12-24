import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditActor } from "./audit";
import { logAudit } from "./audit";
import {
  listCalendarAccess,
  shareCalendar,
  unshareCalendar,
  type CalendarRole,
  type CalendarShareError,
} from "./google-calendar";

// The fleet calendar in staff's own Google Calendar (D43): a staff member asks from the profile
// menu, the owner grants or withdraws on /admin/calendar. Google keeps who has access; the site
// keeps only the pending requests. Callers have run requireAdmin / requireOwner.

export async function getOwnCalendarRequest(userId: string) {
  return prisma.calendarAccessRequest.findUnique({
    where: { userId },
    select: { email: true, createdAt: true },
  });
}

/** One request per staff member: a new one replaces the previous (another Google address). */
export async function requestCalendarAccess(actor: AuditActor, email: string): Promise<void> {
  await prisma.calendarAccessRequest.upsert({
    where: { userId: actor.id },
    create: { userId: actor.id, email },
    update: { email, createdAt: new Date() },
  });
  await logAudit(actor, { action: "calendar.request", targetType: "user", targetId: actor.id });
}

export async function cancelCalendarRequest(userId: string): Promise<void> {
  await prisma.calendarAccessRequest.deleteMany({ where: { userId } });
}

export async function listCalendarRequests() {
  return prisma.calendarAccessRequest.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, createdAt: true, user: { select: { name: true } } },
  });
}

/** Shares the calendar with the address given, then closes the request (if it came from one). */
export async function grantCalendarAccess(
  actor: AuditActor,
  email: string,
  role: CalendarRole,
): Promise<CalendarShareError | null> {
  const error = await shareCalendar(email, role);
  if (error) return error;
  await prisma.calendarAccessRequest.deleteMany({ where: { email } });
  await logAudit(actor, {
    action: "calendar.share",
    targetType: "site",
    details: { role },
  });
  return null;
}

export async function refuseCalendarRequest(
  actor: AuditActor,
  requestId: string,
): Promise<"statusChanged" | null> {
  const { count } = await prisma.calendarAccessRequest.deleteMany({ where: { id: requestId } });
  // Already refused, cancelled or shared meanwhile (another tab): said, nothing logged.
  if (count === 0) return "statusChanged";
  await logAudit(actor, { action: "calendar.refuse", targetType: "site" });
  return null;
}

/** Withdraws an access read from Google; the calendar's owner cannot be removed from here. */
export async function withdrawCalendarAccess(
  actor: AuditActor,
  ruleId: string,
): Promise<CalendarShareError | "owner" | null> {
  const access = await listCalendarAccess();
  if (typeof access === "string") return access;
  const rule = access.find((a) => a.ruleId === ruleId);
  if (!rule) return null;
  if (rule.role === "owner") return "owner";
  const error = await unshareCalendar(ruleId);
  if (error) return error;
  await logAudit(actor, { action: "calendar.unshare", targetType: "site" });
  return null;
}

/**
 * Someone left the team: the calendar shared with their account's address is withdrawn. Google
 * alone knows who has it (D43): one shared with another address is withdrawn by the owner on
 * /admin/calendar, whose list says so. Never blocks the change of role: a Google error is logged.
 */
export async function withdrawFormerMemberCalendar(actor: AuditActor, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const access = await listCalendarAccess();
  if (!user || typeof access === "string") return;
  const own = access.filter((a) => a.email.toLowerCase() === user.email.toLowerCase());
  for (const { ruleId } of own) {
    const error = await withdrawCalendarAccess(actor, ruleId);
    if (error) console.error("[calendar] access of a former member not withdrawn:", error);
  }
}

/** Owner accepts a request: the address is read from the request, never from the page. */
export async function grantCalendarRequest(
  actor: AuditActor,
  requestId: string,
  role: CalendarRole,
): Promise<CalendarShareError | "statusChanged" | null> {
  const request = await prisma.calendarAccessRequest.findUnique({
    where: { id: requestId, user: { role: { not: "CLIENT" } } },
    select: { email: true },
  });
  if (!request) return "statusChanged"; // refused or cancelled meanwhile
  return grantCalendarAccess(actor, request.email, role);
}
