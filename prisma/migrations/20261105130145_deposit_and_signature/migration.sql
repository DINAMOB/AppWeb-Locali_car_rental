-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('NONE', 'ON_SITE', 'HELD', 'RELEASED', 'CAPTURED');

-- CreateEnum
CREATE TYPE "SignatureRole" AS ENUM ('CUSTOMER', 'AGENCY');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "depositCapturedCents" INTEGER,
ADD COLUMN     "depositHeldAt" TIMESTAMPTZ(3),
ADD COLUMN     "depositHeldUntil" TIMESTAMPTZ(3),
ADD COLUMN     "depositIntentId" TEXT,
ADD COLUMN     "depositStatus" "DepositStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "youngDriver" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "youngDriverDepositCents" INTEGER;

-- CreateTable
CREATE TABLE "ContractSignature" (
    "id" UUID NOT NULL,
    "contractId" UUID NOT NULL,
    "role" "SignatureRole" NOT NULL,
    "signerId" UUID,
    "signerName" TEXT NOT NULL,
    "signedAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "digest" TEXT NOT NULL,

    CONSTRAINT "ContractSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContractSignature_contractId_idx" ON "ContractSignature"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_depositIntentId_key" ON "Booking"("depositIntentId");

-- AddForeignKey
ALTER TABLE "ContractSignature" ADD CONSTRAINT "ContractSignature_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "RentalContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractSignature" ADD CONSTRAINT "ContractSignature_signerId_fkey" FOREIGN KEY ("signerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written: bookings already confirmed were paid or handled at the counter under the old flow.
UPDATE "Booking" SET "depositStatus" = 'ON_SITE' WHERE "status" IN ('CONFIRMED', 'COMPLETED');
