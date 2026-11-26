-- Hand-written: Prisma cannot express partial unique indexes.
-- Before: one main invoice and ONE credit note per booking (extensionId IS NULL). A booking paid,
-- extended with a separate invoice, then cancelled needs a credit note for each invoice, and the
-- second one was refused, failing the whole cancellation.
-- Now: one main invoice per booking. Credit notes stay one per credited invoice through the
-- unique "creditedInvoiceId" (Invoice_creditedInvoiceId_key).
DROP INDEX "Invoice_main_per_booking";
CREATE UNIQUE INDEX "Invoice_main_per_booking" ON "Invoice"("bookingId")
  WHERE "kind" = 'INVOICE' AND "extensionId" IS NULL;
