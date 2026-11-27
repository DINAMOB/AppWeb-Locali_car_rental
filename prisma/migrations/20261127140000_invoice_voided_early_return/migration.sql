-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "plannedEndAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "voidedAt" TIMESTAMPTZ(3);

-- Invoices already cancelled by a credit note.
UPDATE "Invoice" i SET "voidedAt" = c."issuedAt"
FROM "Invoice" c WHERE c."creditedInvoiceId" = i."id";

-- Hand-written: Prisma cannot express partial unique indexes. One CURRENT main invoice per
-- booking: once credited (voidedAt set), a corrected invoice may be issued (D36).
DROP INDEX "Invoice_main_per_booking";
CREATE UNIQUE INDEX "Invoice_main_per_booking" ON "Invoice"("bookingId")
  WHERE "kind" = 'INVOICE' AND "extensionId" IS NULL AND "voidedAt" IS NULL;
