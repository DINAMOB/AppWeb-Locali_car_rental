import "server-only";
import type Stripe from "stripe";
import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/routing";
import type { AdminActionError } from "@/lib/admin-action";
import { lapsesAt } from "@/lib/booking-lapse";
import {
  canHoldDepositOnline,
  DEPOSIT_HOLD_DAYS_BEFORE_START,
  depositCheckoutParams,
  depositReminderDue,
  holdFromIntent,
  LAST_DEPOSIT_REMINDER_HOURS,
} from "@/lib/deposit";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { sendEmailAfterResponse, sendEmailsAfterResponse, type Email } from "./email";
import { bookingConfirmedEmail, depositReminderEmail, emailLocale } from "./email-templates";
import { recordOnlineExtensionPayment } from "./extensions";
import { getStripe } from "./stripe";

// Deposit of a booking (src/lib/deposit.ts). Stripe's word is final on the money: each call to
// Stripe comes first, the row follows, and the webhook repairs a row left behind.

const MESSAGES = { fr, en } satisfies Record<Locale, unknown>;

const customerOf = {
  reference: true,
  user: { select: { email: true, name: true, locale: true, deletedAt: true } },
} as const;

async function notifyConfirmed(bookingId: string) {
  const { reference, user } = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: customerOf,
  });
  // Archived accounts have no address left (deleted-…@deleted.invalid).
  if (user.deletedAt) return;
  sendEmailAfterResponse({
    ...bookingConfirmedEmail(user.email, emailLocale(user.locale), user.name, reference, bookingId),
    bookingId,
  });
}

/** Stripe page where the customer holds the deposit. userId from requireUser(). Null: not now. */
export async function startDepositHold(
  userId: string,
  bookingId: string,
  locale: Locale,
  now: Date,
): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: {
      id: true,
      reference: true,
      status: true,
      depositStatus: true,
      depositCents: true,
      startAt: true,
      endAt: true,
      user: { select: { email: true } },
    },
  });
  if (!booking || !canHoldDepositOnline(booking, now)) return null;
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "Booking.depositHold",
  });
  const page = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${booking.id}`;
  const session = await stripe.checkout.sessions.create(
    depositCheckoutParams({
      bookingId: booking.id,
      reference: booking.reference,
      label: t("stripeLabel", { reference: booking.reference }),
      depositCents: booking.depositCents,
      email: booking.user.email,
      locale,
      successUrl: `${page}?deposit=done`,
      cancelUrl: page,
    }),
  );
  await prisma.booking.update({
    where: { id: booking.id },
    data: { stripeCheckoutSessionId: session.id },
  });
  return session.url;
}

/**
 * The hold is in place: the deposit is secured, which confirms the booking. Stripe may send the
 * event several times. A second hold (two tabs) or one on a cancelled booking is given back.
 */
async function applyDepositHold(intent: Stripe.PaymentIntent, stripe: Stripe, now: Date) {
  const hold = holdFromIntent(intent);
  if (!hold) return;
  const booking = await prisma.booking.findUnique({
    where: { id: hold.bookingId },
    select: { status: true, depositCents: true, depositIntentId: true },
  });
  if (!booking || booking.depositIntentId === hold.intentId) return;

  const heldUntil = await holdEnd(intent, stripe);
  const { count } = await prisma.booking.updateMany({
    where: {
      id: hold.bookingId,
      status: { in: ["PENDING", "CONFIRMED"] },
      depositStatus: { in: ["NONE", "RELEASED", "ON_SITE"] },
      depositCents: { lte: hold.amountCents },
    },
    data: {
      status: "CONFIRMED",
      depositStatus: "HELD",
      depositIntentId: hold.intentId,
      depositHeldAt: now,
      depositHeldUntil: heldUntil,
    },
  });
  if (count !== 1) {
    // The same event delivered twice at once: the other delivery recorded this very hold.
    const current = await prisma.booking.findUnique({
      where: { id: hold.bookingId },
      select: { depositIntentId: true },
    });
    if (current?.depositIntentId === hold.intentId) return;
    await stripe.paymentIntents.cancel(hold.intentId);
    return;
  }
  if (booking.status === "PENDING") await notifyConfirmed(hold.bookingId);
}

/** How long Stripe keeps the hold. Only a reminder for staff: a failed read must not lose it. */
async function holdEnd(intent: Stripe.PaymentIntent, stripe: Stripe): Promise<Date | null> {
  if (typeof intent.latest_charge !== "string") return null;
  try {
    const charge = await stripe.charges.retrieve(intent.latest_charge);
    const seconds = charge.payment_method_details?.card?.capture_before;
    return seconds ? new Date(seconds * 1000) : null;
  } catch (e) {
    console.error("[deposit] hold end not read:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Signature already checked by the route. A throw makes Stripe send the event again. */
export async function handleStripeEvent(event: Stripe.Event, stripe: Stripe, now: Date) {
  const intent = event.data.object as Stripe.PaymentIntent;
  if (event.type === "payment_intent.amount_capturable_updated") {
    await applyDepositHold(intent, stripe, now);
  } else if (event.type === "payment_intent.succeeded") {
    // Extra amount of an extension paid online. A captured deposit also succeeds: no extension
    // on it, ignored there.
    await recordOnlineExtensionPayment(intent, stripe, now);
  } else if (event.type === "payment_intent.canceled") {
    // Released by staff, or lapsed at Stripe: the deposit is no longer secured either way.
    await prisma.booking.updateMany({
      where: { depositIntentId: intent.id, depositStatus: "HELD" },
      data: { depositStatus: "RELEASED", depositHeldUntil: null },
    });
  }
}

/** Staff lets the customer leave the deposit at the counter: this confirms the booking. */
export async function allowOnSiteDeposit(bookingId: string) {
  const { count } = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      status: { in: ["PENDING", "CONFIRMED"] },
      depositStatus: { in: ["NONE", "RELEASED"] },
      inspections: { none: { kind: "PICKUP" } },
    },
    data: { status: "CONFIRMED", depositStatus: "ON_SITE" },
  });
  if (count !== 1) return false;
  await notifyConfirmed(bookingId);
  return true;
}

type DepositResult = { ok: true; reference: string } | { ok: false; error: AdminActionError };

async function heldDeposit(bookingId: string) {
  return prisma.booking.findFirst({
    where: { id: bookingId, depositStatus: "HELD", depositIntentId: { not: null } },
    select: {
      reference: true,
      depositCents: true,
      depositIntentId: true,
      inspections: { select: { kind: true } },
    },
  });
}

/** Gives the hold back. Never while the car is out: it covers exactly that time. */
export async function releaseDeposit(bookingId: string): Promise<DepositResult> {
  const stripe = getStripe();
  const booking = await heldDeposit(bookingId);
  if (!booking) return { ok: false, error: "depositNotHeld" };
  if (!stripe) return { ok: false, error: "depositUnavailable" };
  const kinds = booking.inspections.map((i) => i.kind);
  if (kinds.includes("PICKUP") && !kinds.includes("RETURN")) {
    return { ok: false, error: "depositVehicleOut" };
  }
  try {
    await stripe.paymentIntents.cancel(booking.depositIntentId!);
  } catch (e) {
    console.error("[deposit] release failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "depositUnavailable" };
  }
  await prisma.booking.update({
    where: { id: bookingId },
    data: { depositStatus: "RELEASED", depositHeldUntil: null },
  });
  return { ok: true, reference: booking.reference };
}

/** Keeps part of the hold after the handover (damage…); Stripe releases the rest. */
export async function captureDeposit(bookingId: string, cents: number): Promise<DepositResult> {
  const stripe = getStripe();
  const booking = await heldDeposit(bookingId);
  if (!booking) return { ok: false, error: "depositNotHeld" };
  if (!stripe) return { ok: false, error: "depositUnavailable" };
  if (cents <= 0 || cents > booking.depositCents) return { ok: false, error: "invalidAmount" };
  if (!booking.inspections.some((i) => i.kind === "PICKUP")) {
    return { ok: false, error: "depositNotHeld" };
  }
  try {
    await stripe.paymentIntents.capture(booking.depositIntentId!, { amount_to_capture: cents });
  } catch (e) {
    console.error("[deposit] capture failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "depositUnavailable" };
  }
  await prisma.booking.update({
    where: { id: bookingId },
    data: { depositStatus: "CAPTURED", depositCapturedCents: cents, depositHeldUntil: null },
  });
  return { ok: true, reference: booking.reference };
}

/**
 * Emails the customers whose deposit is still to hold (depositReminderDue): when online hold opens,
 * then the day before the pick-up. Run by the scheduled task (/api/cron/bookings). Bookings with the
 * deposit at the counter (D32, all of them now) get one email the day before, Stripe or not: what to bring. The counter is raised by a
 * conditional update first, so two runs at once never send the same reminder twice.
 */
export async function sendDepositReminders(now: Date): Promise<number> {
  // Everything at the counter (D32): the day-before reminder goes out whether Stripe is configured
  // or not (Stripe may be there for the extension payments only).
  const counter = await sendCounterReminders(now);
  const online = Boolean(getStripe());
  if (!online) return counter;
  const horizon = new Date(now.getTime() + (DEPOSIT_HOLD_DAYS_BEFORE_START + 1) * 86_400_000);
  const candidates = await prisma.booking.findMany({
    where: {
      status: "PENDING",
      depositStatus: { in: ["NONE", "RELEASED"] },
      depositReminders: { lt: 2 },
      startAt: { gt: now, lt: horizon },
      user: { deletedAt: null },
    },
    select: {
      id: true,
      reference: true,
      status: true,
      depositStatus: true,
      depositCents: true,
      depositReminders: true,
      startAt: true,
      user: { select: { email: true, name: true, locale: true } },
    },
    take: 100,
  });
  const emails: Email[] = [];
  for (const b of candidates) {
    const stage = depositReminderDue(b, now, online);
    if (!stage) continue;
    const { count } = await prisma.booking.updateMany({
      where: { id: b.id, status: "PENDING", depositReminders: b.depositReminders },
      data: { depositReminders: stage },
    });
    if (count !== 1) continue;
    emails.push({
      ...depositReminderEmail(
        b.user.email,
        emailLocale(b.user.locale),
        b.user.name,
        online ? stage : "counter",
        {
          ...b,
          lapsesAt: lapsesAt(b.startAt),
        },
      ),
      bookingId: b.id,
    });
  }
  if (emails.length > 0) sendEmailsAfterResponse(emails);
  return counter + emails.length;
}

/**
 * Everything at the counter (D32): bookings are confirmed with the deposit ON_SITE. One reminder
 * the day before the pick-up (what to bring), once per booking (depositReminders set to 2 first,
 * so two runs at once never send it twice).
 */
async function sendCounterReminders(now: Date): Promise<number> {
  const last = new Date(now.getTime() + LAST_DEPOSIT_REMINDER_HOURS * 3_600_000);
  const candidates = await prisma.booking.findMany({
    where: {
      status: "CONFIRMED",
      depositStatus: "ON_SITE",
      depositReminders: { lt: 2 },
      startAt: { gt: now, lte: last },
      inspections: { none: { kind: "PICKUP" } },
      user: { deletedAt: null },
    },
    select: {
      id: true,
      reference: true,
      depositCents: true,
      depositReminders: true,
      startAt: true,
      user: { select: { email: true, name: true, locale: true } },
    },
    take: 100,
  });
  const emails: Email[] = [];
  for (const b of candidates) {
    const { count } = await prisma.booking.updateMany({
      where: { id: b.id, depositReminders: b.depositReminders },
      data: { depositReminders: 2 },
    });
    if (count !== 1) continue;
    emails.push({
      ...depositReminderEmail(b.user.email, emailLocale(b.user.locale), b.user.name, "counter", {
        ...b,
        lapsesAt: lapsesAt(b.startAt),
      }),
      bookingId: b.id,
    });
  }
  if (emails.length > 0) sendEmailsAfterResponse(emails);
  return emails.length;
}
