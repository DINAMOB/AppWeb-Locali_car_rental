-- CreateEnum
CREATE TYPE "VehicleHold" AS ENUM ('WAITING', 'GARAGE', 'TECHNICAL_INSPECTION', 'UNAVAILABLE', 'OUT_OF_ORDER');

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN "holdReason" "VehicleHold";

-- Cars already out of service were back from a rental or taken out by staff: waiting.
UPDATE "Vehicle" SET "holdReason" = 'WAITING' WHERE "inService" = false;

-- Hand-written (Prisma cannot express it): a reason exactly when the car is out of service (D49).
-- Copy it if the migrations are ever regenerated.
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_hold_matches_service"
  CHECK ("inService" = ("holdReason" IS NULL));
