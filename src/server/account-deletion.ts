import "server-only";
import { createFormatter } from "next-intl";
import { formatDateTime } from "@/lib/date-format";
import { AGENCY_TIME_ZONE } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "./email";
import {
  accountDeletedByAgencyEmail,
  accountDeletionScheduledEmail,
  emailLocale,
} from "./email-templates";
import { deleteUserAccount } from "./users";

// Customer accounts removed by the developer (requireDeveloper in the caller):
// - email never verified: deleted at once (sign-up never finished, often a typo or a robot);
// - verified: deletion scheduled ACCOUNT_DELETION_DELAY_MS later, the person is warned by email
//   and may ask the agency to cancel; /api/cron/bookings (every 15 min) then deletes it;
// - verified, deleted now: the developer's choice, confirmed on screen; the person is told by
//   email once it is done (the same email as after the 48 h, worded for both cases).
// The deletion itself is the customer's own one (deleteUserAccount): refused while a rental is
// open, past rentals kept as an archive for the legal retention period.

export const ACCOUNT_DELETION_DELAY_MS = 48 * 3600_000;

export type AccountDeletionError =
  "unknownUser" | "admin" | "activeBooking" | "verified" | "notVerified" | "deletionEmailFailed";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: AccountDeletionError };

async function customer(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      deletedAt: true,
      emailVerified: true,
      email: true,
      name: true,
      locale: true,
    },
  });
  if (!user || user.deletedAt) return { error: "unknownUser" as const };
  if (user.role !== "CLIENT") return { error: "admin" as const };
  return { user };
}

const openBookings = (userId: string) =>
  prisma.booking.count({ where: { userId, status: { in: ["PENDING", "CONFIRMED"] } } });

/** An account whose email was never verified: deleted now, no email (the address is unproven). */
export async function deleteUnverifiedAccount(userId: string, now: Date): Promise<Result> {
  const found = await customer(userId);
  if (!found.user) return { ok: false, error: found.error };
  if (found.user.emailVerified) return { ok: false, error: "verified" };
  const result = await deleteUserAccount(userId, now);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

/** A verified account: deleted in 48 h, the person is told by email now. */
export async function scheduleAccountDeletion(
  userId: string,
  now: Date,
): Promise<Result<{ at: Date }>> {
  const found = await customer(userId);
  if (!found.user) return { ok: false, error: found.error };
  const { user } = found;
  if (!user.emailVerified) return { ok: false, error: "notVerified" };
  if ((await openBookings(userId)) > 0) return { ok: false, error: "activeBooking" };
  const at = new Date(now.getTime() + ACCOUNT_DELETION_DELAY_MS);
  // Already scheduled: the first date stands, nobody gets a second email.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, deletionScheduledAt: null },
    data: { deletionScheduledAt: at },
  });
  if (count === 0) {
    const current = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { deletionScheduledAt: true },
    });
    return { ok: true, at: current.deletionScheduledAt ?? at };
  }
  const locale = emailLocale(user.locale);
  const when = formatDateTime(createFormatter({ locale, timeZone: AGENCY_TIME_ZONE }), at);
  try {
    await sendEmail({
      ...accountDeletionScheduledEmail(user.email, locale, user.name, when),
      userId,
    });
  } catch (e) {
    // Never delete someone who was not warned: the schedule is called off, the developer retries
    // (and the retry sends the email, as nothing is scheduled any more).
    console.error("[account deletion] warning email failed:", e instanceof Error ? e.message : e);
    await prisma.user.updateMany({
      where: { id: userId, deletionScheduledAt: at },
      data: { deletionScheduledAt: null },
    });
    return { ok: false, error: "deletionEmailFailed" };
  }
  return { ok: true, at };
}

/**
 * A verified account deleted now, without the 48 h (developer, after a confirmation). Also for one
 * already scheduled. Same rules as the scheduled deletion: a rental still open refuses it.
 */
export async function deleteVerifiedAccountNow(userId: string, now: Date): Promise<Result> {
  const found = await customer(userId);
  if (!found.user) return { ok: false, error: found.error };
  const { user } = found;
  if (!user.emailVerified) return { ok: false, error: "notVerified" };
  const result = await deleteUserAccount(userId, now);
  if (!result.ok) return { ok: false, error: result.error };
  // Archived (past rentals): the row stays, a schedule left on it is done.
  await prisma.user.updateMany({ where: { id: userId }, data: { deletionScheduledAt: null } });
  try {
    await sendEmail(accountDeletedByAgencyEmail(user.email, emailLocale(user.locale), user.name));
  } catch (e) {
    console.error("[account deletion] email failed:", e instanceof Error ? e.message : e);
  }
  return { ok: true };
}

/** Cancels a scheduled deletion (a mistake, or the customer asked to keep the account). */
export async function cancelAccountDeletion(userId: string): Promise<Result> {
  const { count } = await prisma.user.updateMany({
    where: { id: userId, deletionScheduledAt: { not: null }, deletedAt: null },
    data: { deletionScheduledAt: null },
  });
  return count > 0 ? { ok: true } : { ok: false, error: "unknownUser" };
}

/**
 * Deletes the accounts whose 48 h are over. One refused (a rental opened meanwhile) or failing
 * (storage, database) stays scheduled and is retried at the next run; the developer sees it in the customer list.
 */
export async function runScheduledDeletions(now: Date): Promise<{
  deleted: number;
  blocked: number;
}> {
  const due = await prisma.user.findMany({
    where: { deletionScheduledAt: { lte: now }, deletedAt: null, role: "CLIENT" },
    select: { id: true, email: true, name: true, locale: true, deletionScheduledAt: true },
    take: 100,
  });
  let deleted = 0;
  let blocked = 0;
  for (const user of due) {
    // Claimed first (the schedule cleared in one conditional write): a second run at the same time
    // finds nothing left to claim, so nobody is deleted, audited or emailed twice.
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, deletionScheduledAt: { lte: now }, deletedAt: null },
      data: { deletionScheduledAt: null },
    });
    if (count !== 1) continue;
    let result: Awaited<ReturnType<typeof deleteUserAccount>> | null;
    try {
      result = await deleteUserAccount(user.id, now);
    } catch (e) {
      // Storage or database down: the claim must not lose the schedule, nor stop the others.
      console.error("[account deletion] failed:", e instanceof Error ? e.message : e);
      result = null;
    }
    if (!result?.ok) {
      // A rental opened meanwhile, or an error: scheduled again, retried at the next run.
      await prisma.user.updateMany({
        where: { id: user.id, deletionScheduledAt: null, deletedAt: null },
        data: { deletionScheduledAt: user.deletionScheduledAt },
      });
      blocked++;
      continue;
    }
    deleted++;
    await prisma.auditLog.create({
      data: {
        actorId: null,
        actorName: "Scheduled deletion",
        action: "user.delete",
        targetType: "user",
        targetId: user.id,
        details: { scheduled: true },
      },
    });
    try {
      await sendEmail(accountDeletedByAgencyEmail(user.email, emailLocale(user.locale), user.name));
    } catch (e) {
      console.error("[account deletion] email failed:", e instanceof Error ? e.message : e);
    }
  }
  return { deleted, blocked };
}
