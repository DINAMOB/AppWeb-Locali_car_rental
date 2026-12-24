-- Night delivery prices (owner request 2026-12-24): the day ones until the agency sets them.
ALTER TABLE "SiteSettings" ADD COLUMN "deliveryNightRatePerKmCents" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN "deliveryNightFlatFeeCents" INTEGER NOT NULL DEFAULT 1500;
UPDATE "SiteSettings" SET "deliveryNightRatePerKmCents" = "deliveryRatePerKmCents",
  "deliveryNightFlatFeeCents" = "deliveryFlatFeeCents";
