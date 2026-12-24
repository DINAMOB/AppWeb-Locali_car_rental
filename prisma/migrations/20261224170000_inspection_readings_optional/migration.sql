-- A rental already under way is recorded with the car and its dates only (D28, owner request
-- 2026-12-24): its paper readings may be left out.
ALTER TABLE "Inspection" ALTER COLUMN "mileageKm" DROP NOT NULL;
ALTER TABLE "Inspection" ALTER COLUMN "fuelEighths" DROP NOT NULL;
