-- CreateEnum
CREATE TYPE "FuelType" AS ENUM ('PETROL', 'DIESEL', 'ELECTRIC');

-- Existing vehicles get PETROL; the admin (or the seed) sets the real fuel.
ALTER TABLE "Vehicle" ADD COLUMN "fuel" "FuelType" NOT NULL DEFAULT 'PETROL';
ALTER TABLE "Vehicle" ALTER COLUMN "fuel" DROP DEFAULT;
CREATE INDEX "Vehicle_fuel_idx" ON "Vehicle"("fuel");
