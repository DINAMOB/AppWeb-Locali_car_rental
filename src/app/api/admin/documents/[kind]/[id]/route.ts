import type { NextRequest } from "next/server";
import { hasLocale } from "next-intl";
import { z } from "zod";
import { routing, toLocale, type Locale } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { AdminPermission } from "@/server/roles";
import { logAuditAfterResponse } from "@/server/audit";
import { staffRouteAllowed } from "@/server/auth";
import {
  PdfUnavailable,
  renderBookingTermsPdf,
  renderContractPdf,
  renderInvoicePdf,
} from "@/server/pdf/render";
import { pdfResponse } from "@/server/pdf/response";

/**
 * Who may open each kind: the documents space (LEGAL, D61: a booking's documents as sent) or the
 * right of the booking file. The full contract (licence, identity) needs BOOKINGS, see below.
 */
const PERMISSIONS = {
  contract: ["LEGAL", "BOOKINGS"],
  terms: ["LEGAL", "BOOKINGS"],
  invoice: ["LEGAL", "PAYMENTS"],
} satisfies Record<string, AdminPermission[]>;
type Kind = keyof typeof PERMISSIONS;

/**
 * PDF of a booking's document, staff only (D61): /api/admin/documents/contract/<bookingId>,
 * /terms/<bookingId> (the CGL frozen in the contract), /invoice/<invoiceId>. ?variant=full|email
 * (contract: "full" holds the licence and identity data, BOOKINGS only; "email" is what the
 * customer received, and what anyone else gets),
 * ?locale=fr|en (default: the document's own language), ?download=1 to save instead of open.
 * Customers get their PDFs by email: no public surface here. Anyone else gets a plain 404.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/documents/[kind]/[id]">,
) {
  const { kind: rawKind, id } = await ctx.params;
  if (!Object.hasOwn(PERMISSIONS, rawKind) || !z.uuid().safeParse(id).success) return notFound();
  const kind = rawKind as Kind;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !(await staffRouteAllowed(session, PERMISSIONS[kind]))) return notFound();

  const params = request.nextUrl.searchParams;
  const asked = params.get("locale");
  const locale: Locale | undefined = hasLocale(routing.locales, asked) ? asked : undefined;
  // The licence, identity number and birth date stay with the Réservations right (docs/legal.md):
  // anyone else (documents space, LEGAL) gets the contract as e-mailed to the customer.
  const variant =
    params.get("variant") !== "email" &&
    kind === "contract" &&
    (await staffRouteAllowed(session, ["BOOKINGS"]))
      ? "full"
      : "email";
  try {
    const file =
      kind === "contract"
        ? await renderContractPdf(id, { locale, variant })
        : kind === "terms"
          ? await renderBookingTermsPdf(id)
          : await renderInvoicePdf(id, locale ?? (await customerLocale(id)));
    // The PDF shows personal data: who opened which document.
    logAuditAfterResponse(session.user, {
      action: "documents.pdf",
      targetType: kind === "invoice" ? "invoice" : "booking",
      targetId: id,
      details: { kind, ...(kind === "contract" && { variant }) },
    });
    return pdfResponse(file, params.get("download") === "1");
  } catch (e) {
    if (e instanceof PdfUnavailable) return notFound();
    throw e;
  }
}

/**
 * An invoice is written in its customer's language by default (as emailed to the customer). One
 * billed to the SAV partner went out in the sender's language: the documents space offers both.
 */
async function customerLocale(invoiceId: string): Promise<Locale> {
  const row = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { booking: { select: { user: { select: { locale: true } } } } },
  });
  return toLocale(row?.booking.user.locale);
}

function notFound() {
  return new Response(null, { status: 404 });
}
