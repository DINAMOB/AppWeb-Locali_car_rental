-- CreateEnum
CREATE TYPE "VehicleCategory" AS ENUM ('CITY', 'COMPACT', 'SUV', 'MINIVAN', 'VAN');

-- Existing vehicles get CITY; the admin (or the seed) sets the real category.
ALTER TABLE "Vehicle" ADD COLUMN "category" "VehicleCategory" NOT NULL DEFAULT 'CITY';
ALTER TABLE "Vehicle" ALTER COLUMN "category" DROP DEFAULT;
CREATE INDEX "Vehicle_category_idx" ON "Vehicle"("category");

-- Existing bookings get a reference derived from their id; new ones use
-- generateBookingReference() (unambiguous alphabet, no 0/O/1/I).
ALTER TABLE "Booking" ADD COLUMN "reference" TEXT;
UPDATE "Booking" SET "reference" = 'LOC-' || upper(substr(md5("id"::text), 1, 6));
ALTER TABLE "Booking" ALTER COLUMN "reference" SET NOT NULL;
CREATE UNIQUE INDEX "Booking_reference_key" ON "Booking"("reference");
