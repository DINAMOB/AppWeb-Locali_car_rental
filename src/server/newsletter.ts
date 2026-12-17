import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { isValidUnsubscribeToken, unsubscribeToken } from "@/lib/unsubscribe-token";
import { sendEmailsAfterResponse } from "./email";
import { discountOfferEmail, emailLocale } from "./email-templates";

// Offers newsletter: commercial email, so customers opt in themselves (CPCE L34-5, never
// ticked for them) and leave in one click. Accounts only: docs/legal.md section 3.

/** userId from requireUser(). */
export async function getNewsletterState(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { offersOptInAt: true },
  });
}

/** The date is the proof of consent. Leaving erases it. */
export async function setNewsletterOptIn(userId: string, subscribed: boolean, now: Date) {
  await prisma.user.update({
    where: { id: userId },
    data: { offersOptInAt: subscribed ? now : null },
  });
}

/** Whether this link is genuine (a malformed id must not reach Postgres). */
export function checkUnsubscribeLink(userId: unknown, token: unknown): userId is string {
  return (
    z.uuid().safeParse(userId).success &&
    typeof token === "string" &&
    isValidUnsubscribeToken(userId as string, token, env.BETTER_AUTH_SECRET)
  );
}

/** Status behind the unsubscribe page; null for an account that no longer exists. */
export function getUnsubscribeState(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { offersOptInAt: true } });
}

/** From a checked link. updateMany: an account deleted since is not an error. */
export async function unsubscribe(userId: string) {
  await prisma.user.updateMany({ where: { id: userId }, data: { offersOptInAt: null } });
}

/** Who may receive it: subscribed, address confirmed, account not archived. */
const subscribers = {
  offersOptInAt: { not: null },
  emailVerified: true,
  deletedAt: null,
} as const;

export function countSubscribers() {
  return prisma.user.count({ where: subscribers });
}

/**
 * Staff announces a discount: every subscriber, or only its customer for a personal one. Once
 * per discount: announcedAt is claimed before sending, so a double click sends nothing twice.
 * Null if it cannot be announced (ended, deactivated, announced already) or nobody can receive
 * it. A failed email is logged, not retried: resending would reach the others twice.
 */
export async function announceDiscount(discountId: string, now: Date) {
  const discount = await prisma.discount.findUnique({
    where: { id: discountId },
    select: {
      id: true,
      percent: true,
      code: true,
      minDays: true,
      maxDays: true,
      userId: true,
      vehicleId: true,
      category: true,
      startsAt: true,
      endsAt: true,
      weekdays: true,
      days: true,
      vehicle: { select: { brand: true, model: true } },
    },
  });
  if (!discount) return null;
  const recipients = await prisma.user.findMany({
    where: { ...subscribers, ...(discount.userId && { id: discount.userId }) },
    select: { id: true, email: true, name: true, locale: true },
  });
  if (recipients.length === 0) return null;

  const { count } = await prisma.discount.updateMany({
    where: {
      id: discountId,
      active: true,
      announcedAt: null,
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    },
    data: { announcedAt: now },
  });
  if (count !== 1) return null;

  sendEmailsAfterResponse(
    recipients.map((r) => ({
      ...discountOfferEmail(
        r.email,
        emailLocale(r.locale),
        r.name,
        discount,
        r.id,
        unsubscribeToken(r.id, env.BETTER_AUTH_SECRET),
      ),
      userId: r.id,
    })),
  );
  return { recipients: recipients.length };
}
