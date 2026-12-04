-- Hand-written, in its own migration: a new enum value cannot be used in the transaction that
-- adds it. Same rule as before (ScannedDocument_link_matches_kind), licence and identity photos on
-- a booking (D41).
ALTER TABLE "ScannedDocument" DROP CONSTRAINT "ScannedDocument_link_matches_kind";
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_link_matches_kind" CHECK (
  ("kind" = 'LICENSE' AND "userId" IS NOT NULL AND "bookingId" IS NULL AND "vehicleId" IS NULL)
  OR ("kind" IN ('SIGNED_CONTRACT', 'CUSTOMER_INVOICE', 'SERVICE_ORDER', 'DRIVER_LICENSE', 'IDENTITY_DOCUMENT') AND "bookingId" IS NOT NULL AND "userId" IS NULL AND "vehicleId" IS NULL)
  OR ("kind" IN ('SUPPLIER_INVOICE', 'VEHICLE_DOCUMENT') AND "vehicleId" IS NOT NULL AND "userId" IS NULL AND "bookingId" IS NULL)
);
