import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { EMAIL_LOG_PAGE_SIZE, type EmailLogFilter } from "@/lib/email-log";
import { prisma } from "@/lib/prisma";

// Reading the log of the emails sent (D60). Written by sendEmail only (src/server/email.ts).

const ROW = {
  id: true,
  createdAt: true,
  template: true,
  recipient: true,
  status: true,
  error: true,
  messageId: true,
  booking: { select: { id: true, reference: true } },
} as const;

/** Newest first, EMAIL_LOG_PAGE_SIZE per page (caller: requireAdmin("AUDIT")). */
export async function listEmailLog(filter: EmailLogFilter) {
  const where: Prisma.EmailLogWhereInput = {
    ...(filter.status && { status: filter.status }),
    ...(filter.template && { template: filter.template }),
    ...(filter.recipient && {
      recipient: { contains: filter.recipient.toLowerCase(), mode: "insensitive" },
    }),
  };
  const rows = await prisma.emailLog.findMany({
    where,
    select: ROW,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: EMAIL_LOG_PAGE_SIZE + 1,
    ...(filter.cursor && { cursor: { id: filter.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, EMAIL_LOG_PAGE_SIZE);
  return {
    rows: page,
    nextCursor: rows.length > EMAIL_LOG_PAGE_SIZE ? page.at(-1)!.id : null,
  };
}

/** Models found in the log, for the filter. */
export async function listEmailLogTemplates(): Promise<string[]> {
  const rows = await prisma.emailLog.groupBy({ by: ["template"], orderBy: { template: "asc" } });
  return rows.map((r) => r.template);
}

/** The emails of one booking, newest first (caller: requireAdmin("BOOKINGS")). */
export function listBookingEmails(bookingId: string) {
  return prisma.emailLog.findMany({
    where: { bookingId },
    select: { id: true, createdAt: true, template: true, recipient: true, status: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}
