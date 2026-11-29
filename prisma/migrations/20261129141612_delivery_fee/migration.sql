-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "deliveryFeeCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deliveryKm" INTEGER,
ADD COLUMN     "deliveryUnverified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "deliveryFlatFeeCents" INTEGER NOT NULL DEFAULT 1500,
ADD COLUMN     "deliveryRatePerKmCents" INTEGER NOT NULL DEFAULT 60;
