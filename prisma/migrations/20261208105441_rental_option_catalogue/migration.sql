/*
  Warnings:

  - You are about to drop the `VehicleOption` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "BookingOption" DROP CONSTRAINT "BookingOption_optionId_fkey";

-- DropForeignKey
ALTER TABLE "VehicleOption" DROP CONSTRAINT "VehicleOption_vehicleId_fkey";

-- AlterTable
ALTER TABLE "BookingOption" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '';

-- DropTable
DROP TABLE "VehicleOption";

-- CreateTable
CREATE TABLE "RentalOption" (
    "id" UUID NOT NULL,
    "vehicleId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "dailyRateCents" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleRentalOption" (
    "vehicleId" UUID NOT NULL,
    "optionId" UUID NOT NULL,

    CONSTRAINT "VehicleRentalOption_pkey" PRIMARY KEY ("vehicleId","optionId")
);

-- CreateIndex
CREATE INDEX "RentalOption_vehicleId_idx" ON "RentalOption"("vehicleId");

-- CreateIndex
CREATE INDEX "VehicleRentalOption_optionId_idx" ON "VehicleRentalOption"("optionId");

-- AddForeignKey
ALTER TABLE "RentalOption" ADD CONSTRAINT "RentalOption_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleRentalOption" ADD CONSTRAINT "VehicleRentalOption_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleRentalOption" ADD CONSTRAINT "VehicleRentalOption_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "RentalOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingOption" ADD CONSTRAINT "BookingOption_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "RentalOption"("id") ON DELETE SET NULL ON UPDATE CASCADE;
