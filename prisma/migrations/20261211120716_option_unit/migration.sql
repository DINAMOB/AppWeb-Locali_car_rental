-- CreateEnum
CREATE TYPE "OptionUnit" AS ENUM ('DAY', 'RENTAL');

-- AlterTable
ALTER TABLE "BookingOption" ADD COLUMN     "unit" "OptionUnit" NOT NULL DEFAULT 'DAY';

-- AlterTable
ALTER TABLE "RentalOption" ADD COLUMN     "unit" "OptionUnit" NOT NULL DEFAULT 'DAY';
