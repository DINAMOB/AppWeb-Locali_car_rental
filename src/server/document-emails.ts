import "server-only";
import type { Locale } from "@/i18n/routing";
import type { EmailAttachment } from "./email";
import { prisma } from "@/lib/prisma";
import { renderContractPdf, renderInvoicePdf, type PdfFile } from "./pdf/render";
import { getObject } from "./storage";

// The PDFs that go with an email (D61), as lazy builders: sendEmail runs them just before
// sending, after the response, and sends without them if they fail (src/server/email.ts).
// Callers only attach documents of the recipient's own booking.

const asAttachment = ({ filename, content }: PdfFile): EmailAttachment => ({
  filename,
  content,
  contentType: "application/pdf",
});

/**
 * The contract with its amendments and signatures, in its own language. Always the "email"
 * variant: no licence, identity number or birth date in an email (docs/legal.md).
 */
export const contractAttachment = (bookingId: string) => async () => [
  asAttachment(await renderContractPdf(bookingId, { variant: "email" })),
];

/** Invoices or credit notes, in that order, in the recipient's language. */
export const invoiceAttachments = (invoiceIds: string[], locale: Locale) => async () =>
  (await Promise.all(invoiceIds.map((id) => renderInvoicePdf(id, locale)))).map(asAttachment);

/**
 * The partner's own order form, as photographed at the counter (SERVICE_ORDER scan, D40), for the
 * partner's invoice email (owner request 2026-12-24). The newest scan of the booking; none = none.
 * Named after the order number (CAP89999.pdf), else the booking reference.
 */
export const orderScanAttachments = (bookingId: string) => async (): Promise<EmailAttachment[]> => {
  const scan = await prisma.scannedDocument.findFirst({
    where: { bookingId, kind: "SERVICE_ORDER" },
    orderBy: { createdAt: "desc" },
    select: {
      storageKey: true,
      booking: { select: { reference: true, serviceOrderNumber: true } },
    },
  });
  if (!scan) return [];
  const object = await getObject(scan.storageKey);
  if (!object) return [];
  const name = (scan.booking?.serviceOrderNumber ?? scan.booking?.reference ?? "order").replace(
    /[^A-Za-z0-9-]+/g,
    "-",
  );
  return [
    {
      filename: `${name}.pdf`,
      content: Buffer.from(await new Response(object.body).arrayBuffer()),
      contentType: "application/pdf",
    },
  ];
};
