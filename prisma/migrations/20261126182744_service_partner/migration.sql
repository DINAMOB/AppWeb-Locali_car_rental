-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "billedToPartner" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serviceOrderNumber" TEXT;

-- CreateTable
CREATE TABLE "ServicePartner" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "companyName" TEXT NOT NULL,
    "address" TEXT,
    "vatNumber" TEXT,
    "billingEmail" TEXT NOT NULL,
    "dailyRateCents" INTEGER NOT NULL,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServicePartner_pkey" PRIMARY KEY ("id")
);

-- Hand-written (D34): one partner row, a real price, and a partner booking always carries the
-- partner's order number (it is printed on the invoice the partner pays).
ALTER TABLE "ServicePartner" ADD CONSTRAINT "ServicePartner_single_row" CHECK ("id" = 1);
ALTER TABLE "ServicePartner" ADD CONSTRAINT "ServicePartner_rate_positive" CHECK ("dailyRateCents" > 0);
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_partner_has_order_number"
  CHECK (NOT "billedToPartner" OR "serviceOrderNumber" IS NOT NULL);

CREATE TRIGGER "ServicePartner_live_version" AFTER INSERT OR UPDATE OR DELETE ON "ServicePartner" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
