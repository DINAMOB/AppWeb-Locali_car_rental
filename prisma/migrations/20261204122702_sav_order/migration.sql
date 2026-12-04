-- AlterEnum
ALTER TYPE "ScanKind" ADD VALUE 'SERVICE_ORDER';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "partnerVehiclePlate" TEXT;

-- Hand-written (D40): a courtesy booking may wait for the partner's order form (PENDING); once
-- confirmed it always carries the order number printed on the partner's invoice.
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_partner_has_order_number";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_partner_has_order_number"
  CHECK (NOT "billedToPartner" OR "serviceOrderNumber" IS NOT NULL OR "status" IN ('PENDING', 'CANCELLED'));
