-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "insuranceExcessCents" INTEGER,
ADD COLUMN     "insuranceExpiresOn" DATE,
ADD COLUMN     "insurancePolicyNumber" TEXT,
ADD COLUMN     "insurerName" TEXT;
