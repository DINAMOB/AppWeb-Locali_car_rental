import "server-only";
import { after } from "next/server";
import webpush from "web-push";
import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { formatDateTimeRange, intlFormatter } from "@/lib/date-format";
import { getContract } from "./contracts";
import { sendEmailsAfterResponse } from "./email";
import { emailLocale, staffAlertEmail } from "./email-templates";
import { emailMessages } from "./email-texts";

/**
 * Alerts to the agency staff who take bookings (D39): a new booking whose contract waits to be
 * signed (or, for the night, to be accepted first: D62), and a reminder when it is still not signed by both sides. By email always, and on the
 * phones where they turned alerts on (Web Push, when the VAPID keys are set).
 *
 * Only the reference, the car and the dates go out: never the customer's name or phone (a push
 * crosses the browser maker's servers, encrypted, but still).
 */
export type StaffAlert = "newBooking" | "signReminder";

/** How long after the booking the reminder waits for both signatures. */
export const SIGN_REMINDER_AFTER_MS = 2 * 60 * 60_000;

const pushReady = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
if (pushReady) {
  webpush.setVapidDetails(
    env.BETTER_AUTH_URL.replace(/\/$/, ""),
    env.VAPID_PUBLIC_KEY!,
    env.VAPID_PRIVATE_KEY!,
  );
}

/** The public key the browser subscribes with; null: phone alerts are off on this server. */
export const vapidPublicKey = (): string | null => (pushReady ? env.VAPID_PUBLIC_KEY! : null);

/** Staff who take bookings: the owner, and admins with the BOOKINGS right (own or by role). */
async function bookingStaff() {
  const users = await prisma.user.findMany({
    where: {
      deletionScheduledAt: null,
      OR: [
        { role: "OWNER" },
        {
          role: "ADMIN",
          OR: [
            { staffRole: { is: { permissions: { has: "BOOKINGS" } } } },
            { staffRole: { is: null }, adminPermissions: { has: "BOOKINGS" } },
          ],
        },
      ],
    },
    select: {
      id: true,
      email: true,
      locale: true,
      pushSubscriptions: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
    },
  });
  return users;
}

async function bookingFacts(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      reference: true,
      startAt: true,
      endAt: true,
      status: true,
      needsApproval: true,
      vehicle: { select: { brand: true, model: true, plate: true } },
    },
  });
}

/** Sends one alert about one booking, after the response (never slows down the customer). */
export function alertStaff(kind: StaffAlert, bookingId: string): void {
  after(async () => {
    try {
      await sendAlert(kind, bookingId);
    } catch (e) {
      console.error("[staff alert failed]", e);
    }
  });
}

async function sendAlert(kind: StaffAlert, bookingId: string) {
  const [booking, staff] = await Promise.all([bookingFacts(bookingId), bookingStaff()]);
  if (!booking || staff.length === 0) return;
  // A night booking asks for a decision, not for a signature (D62).
  const template =
    kind === "signReminder"
      ? "staffSignReminder"
      : booking.needsApproval && booking.status === "PENDING"
        ? "staffNightBooking"
        : "staffNewBooking";
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const car = `${booking.vehicle.brand} ${booking.vehicle.model} · ${booking.vehicle.plate}`;

  const emails = staff.map((s) => {
    const locale = emailLocale(s.locale);
    const dates = formatDateTimeRange(
      intlFormatter(locale, "Indian/Reunion"),
      booking.startAt,
      booking.endAt ??
        createTranslator({ locale, messages: emailMessages(locale), namespace: "Common" })(
          "openEnd",
        ),
    );
    return {
      ...staffAlertEmail(s.email, locale, template, {
        reference: booking.reference,
        dates,
        car,
        url: `${site}/${locale}/admin/bookings/${booking.id}`,
      }),
      bookingId: booking.id,
    };
  });
  sendEmailsAfterResponse(emails);

  if (!pushReady) return;
  const gone: string[] = [];
  await Promise.all(
    staff.flatMap((s) => {
      const locale: Locale = emailLocale(s.locale);
      const t = createTranslator({
        locale,
        messages: emailMessages(locale),
        namespace: "Email",
      });
      const payload = JSON.stringify({
        title: t(`${template}.push`, { reference: booking.reference }),
        body: car,
        url: `/${locale}/admin/bookings/${booking.id}`,
        tag: `booking-${booking.id}`,
      });
      return s.pushSubscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 24 * 3600 },
          );
        } catch (e) {
          // 404 / 410: the browser dropped this subscription; forget it.
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(sub.id);
        }
      });
    }),
  );
  if (gone.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
}

/**
 * Scheduled task (/api/cron/bookings): contracts still not signed by both sides two hours after
 * the booking, before the car goes out. One reminder per booking (signReminderSentAt).
 */
export async function sendSignReminders(now: Date): Promise<number> {
  const due = await prisma.booking.findMany({
    where: {
      // A booking still waiting for its emailed link (expiresAt) is not the agency's yet, and
      // a night booking is accepted before anyone signs (D62).
      OR: [{ status: "CONFIRMED" }, { status: "PENDING", expiresAt: null, needsApproval: false }],
      signReminderSentAt: null,
      createdAt: { lte: new Date(now.getTime() - SIGN_REMINDER_AFTER_MS) },
      startAt: { gt: now },
      contract: { isNot: null },
    },
    select: { id: true },
    take: 50,
  });
  let sent = 0;
  for (const { id } of due) {
    // Claimed first, marked either way (a contract signed meanwhile needs no reminder later): a
    // second run at the same time finds it taken and sends nothing.
    const { count } = await prisma.booking.updateMany({
      where: { id, signReminderSentAt: null },
      data: { signReminderSentAt: now },
    });
    if (count !== 1) continue;
    const file = await getContract(id);
    if (!file?.canSign || (file.signatures.agency && file.signatures.customer)) continue;
    try {
      await sendAlert("signReminder", id);
      sent++;
    } catch (e) {
      console.error("[sign reminder failed]", e);
    }
  }
  return sent;
}

/** A staff member turns phone alerts on for this browser (or refreshes its keys). */
export async function savePushSubscription(
  userId: string,
  sub: { endpoint: string; p256dh: string; auth: string },
) {
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, ...sub },
    update: { userId, p256dh: sub.p256dh, auth: sub.auth },
  });
}

export async function deletePushSubscription(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}
