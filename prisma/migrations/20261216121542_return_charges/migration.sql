-- CreateEnum
CREATE TYPE "BookingChargeKind" AS ENUM ('LATE_RETURN', 'FUEL');

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "fuelEighthCents" INTEGER,
ADD COLUMN     "fuelServiceFeeCents" INTEGER,
ADD COLUMN     "lateReturnGraceMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateReturnHourCents" INTEGER;

-- CreateTable
CREATE TABLE "BookingCharge" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "kind" "BookingChargeKind" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "proposedCents" INTEGER,
    "note" TEXT,
    "createdByStaffName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BookingCharge_bookingId_kind_key" ON "BookingCharge"("bookingId", "kind");

-- AddForeignKey
ALTER TABLE "BookingCharge" ADD CONSTRAINT "BookingCharge_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (D59): a fee is a positive amount (a mistake is withdrawn, never a negative fee),
-- and the return fee settings are amounts in cents, never negative.
ALTER TABLE "BookingCharge" ADD CONSTRAINT "BookingCharge_amount_positive"
  CHECK ("amountCents" > 0 AND "quantity" >= 0);
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_return_fees_positive"
  CHECK ("lateReturnGraceMinutes" >= 0
    AND ("lateReturnHourCents" IS NULL OR "lateReturnHourCents" > 0)
    AND ("fuelEighthCents" IS NULL OR "fuelEighthCents" > 0)
    AND ("fuelServiceFeeCents" IS NULL OR "fuelServiceFeeCents" >= 0));
