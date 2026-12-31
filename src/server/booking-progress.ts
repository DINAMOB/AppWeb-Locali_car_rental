import "server-only";
import { prisma } from "@/lib/prisma";

/** Emails the customer is told to look for, by model key (EmailLog.template). */
const FOLLOWED = [
  "bookingReceived",
  "contractToSign",
  "contractSigned",
  "customerInvoice",
] as const;
export type FollowedEmail = (typeof FOLLOWED)[number];

/**
 * What the customer's booking page says was sent and paid (D84). `userId` from requireUser():
 * someone else's booking gives nothing. Only emails the mail server accepted, at the customer's
 * present address: a copy sent elsewhere (sendInvoiceCopies) is not in their mailbox.
 */
export async function getCustomerBookingProgress(userId: string, email: string, bookingId: string) {
  const [invoice, logs] = await Promise.all([
    prisma.invoice.findFirst({
      where: {
        booking: { id: bookingId, userId, billedToPartner: false },
        kind: "INVOICE",
        extensionId: null,
        voidedAt: null,
      },
      select: { id: true },
    }),
    prisma.emailLog.findMany({
      where: {
        booking: { id: bookingId, userId },
        recipient: { equals: email, mode: "insensitive" },
        status: "SENT",
        template: { in: [...FOLLOWED] },
      },
      select: { template: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  // The latest of each model: asc order, the last one wins.
  const sent: Partial<Record<FollowedEmail, Date>> = {};
  for (const l of logs) sent[l.template as FollowedEmail] = l.createdAt;
  return { invoiceId: invoice?.id ?? null, sent };
}
