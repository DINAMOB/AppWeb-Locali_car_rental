-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "discountCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discountId" UUID,
ADD COLUMN     "discountPercent" INTEGER;

-- CreateTable
CREATE TABLE "Discount" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "minDays" INTEGER NOT NULL DEFAULT 1,
    "vehicleId" UUID,
    "category" "VehicleCategory",
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Discount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Discount_active_idx" ON "Discount"("active");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "Discount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints. Keep in line with src/lib/discount.ts.
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_percent_1_to_90" CHECK ("percent" BETWEEN 1 AND 90);
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_minDays_positive" CHECK ("minDays" >= 1);
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_endsAt_after_startsAt" CHECK ("endsAt" > "startsAt");
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_one_scope" CHECK ("vehicleId" IS NULL OR "category" IS NULL);
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_discountCents_not_negative" CHECK ("discountCents" >= 0);
