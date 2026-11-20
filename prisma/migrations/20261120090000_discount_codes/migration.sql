-- Promo codes: a discount with a code only applies to a booking made with that code.
ALTER TABLE "Discount" ADD COLUMN "code" TEXT;

CREATE UNIQUE INDEX "Discount_code_key" ON "Discount"("code");

-- Written by hand: same form as normalizeDiscountCode (src/lib/discount.ts).
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_code_format" CHECK ("code" ~ '^[A-Z0-9-]{3,30}$');
