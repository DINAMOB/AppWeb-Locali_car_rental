-- AlterTable
ALTER TABLE "Discount" ADD COLUMN     "days" DATE[] DEFAULT ARRAY[]::DATE[],
ADD COLUMN     "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- Hand-written: ISO weekdays only (src/lib/discount.ts, bestDiscount).
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_weekdays_iso" CHECK ("weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]);
