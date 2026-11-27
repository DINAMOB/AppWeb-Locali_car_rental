-- CreateEnum
CREATE TYPE "CarPart" AS ENUM ('FRONT_BUMPER', 'HOOD', 'WINDSHIELD', 'ROOF', 'REAR_WINDOW', 'TRUNK', 'REAR_BUMPER', 'FRONT_LEFT_FENDER', 'FRONT_LEFT_DOOR', 'REAR_LEFT_DOOR', 'REAR_LEFT_QUARTER', 'FRONT_RIGHT_FENDER', 'FRONT_RIGHT_DOOR', 'REAR_RIGHT_DOOR', 'REAR_RIGHT_QUARTER', 'LEFT_MIRROR', 'RIGHT_MIRROR', 'FRONT_LEFT_WHEEL', 'FRONT_RIGHT_WHEEL', 'REAR_LEFT_WHEEL', 'REAR_RIGHT_WHEEL', 'FRONT_LEFT_LIGHT', 'FRONT_RIGHT_LIGHT', 'REAR_LEFT_LIGHT', 'REAR_RIGHT_LIGHT', 'INTERIOR');

-- AlterTable
ALTER TABLE "Damage" ADD COLUMN "part" "CarPart",
ADD COLUMN "markX" INTEGER,
ADD COLUMN "markY" INTEGER,
ALTER COLUMN "location" SET DEFAULT '';

-- Hand-written: a damage says where it is (a part or a text), and a mark on the plan is a
-- whole point inside the plan (320 x 440, src/lib/damage-plan.ts), on a part.
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_has_place" CHECK ("part" IS NOT NULL OR "location" <> '');
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_mark_on_plan" CHECK (
  ("markX" IS NULL AND "markY" IS NULL)
  OR ("part" IS NOT NULL AND "markX" BETWEEN 0 AND 320 AND "markY" BETWEEN 0 AND 440)
);
