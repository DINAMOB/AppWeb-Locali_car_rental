-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "customerNote" TEXT,
ADD COLUMN     "flightNumber" TEXT;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "showYear" BOOLEAN NOT NULL DEFAULT true;
