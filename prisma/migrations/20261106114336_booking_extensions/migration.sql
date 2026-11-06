-- CreateEnum
CREATE TYPE "ExtensionStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED');

-- DropIndex
DROP INDEX "Invoice_bookingId_kind_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "extensionId" UUID;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "extensionId" UUID;

-- CreateTable
CREATE TABLE "BookingExtension" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "previousEndAt" TIMESTAMPTZ(3) NOT NULL,
    "newEndAt" TIMESTAMPTZ(3) NOT NULL,
    "extraDays" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL,
    "extraCents" INTEGER NOT NULL,
    "previousTotalCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "status" "ExtensionStatus" NOT NULL,
    "requestedByStaff" BOOLEAN NOT NULL DEFAULT false,
    "billedSeparately" BOOLEAN NOT NULL DEFAULT false,
    "decidedAt" TIMESTAMPTZ(3),
    "decidedByName" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingExtension_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingExtension_bookingId_status_idx" ON "BookingExtension"("bookingId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_extensionId_key" ON "Invoice"("extensionId");

-- CreateIndex
CREATE INDEX "Invoice_bookingId_idx" ON "Invoice"("bookingId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_extensionId_fkey" FOREIGN KEY ("extensionId") REFERENCES "BookingExtension"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_extensionId_fkey" FOREIGN KEY ("extensionId") REFERENCES "BookingExtension"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingExtension" ADD CONSTRAINT "BookingExtension_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written: Prisma cannot express partial unique indexes.
-- One main invoice (and one credit note) per booking; extension invoices come on top.
CREATE UNIQUE INDEX "Invoice_main_per_booking" ON "Invoice"("bookingId", "kind") WHERE "extensionId" IS NULL;
-- One extension request waiting at a time per booking.
CREATE UNIQUE INDEX "BookingExtension_one_request" ON "BookingExtension"("bookingId") WHERE "status" = 'REQUESTED';
