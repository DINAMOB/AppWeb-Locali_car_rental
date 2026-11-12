-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "inService" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "outOfServiceSince" TIMESTAMPTZ(3);

