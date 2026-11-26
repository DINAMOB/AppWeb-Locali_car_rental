-- CreateEnum
CREATE TYPE "ScanKind" AS ENUM ('LICENSE', 'SIGNED_CONTRACT', 'CUSTOMER_INVOICE', 'SUPPLIER_INVOICE');

-- CreateTable
CREATE TABLE "ScannedDocument" (
    "id" UUID NOT NULL,
    "kind" "ScanKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "userId" UUID,
    "bookingId" UUID,
    "vehicleId" UUID,
    "label" TEXT,
    "createdById" UUID,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScannedDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScannedDocument_storageKey_key" ON "ScannedDocument"("storageKey");

-- CreateIndex
CREATE INDEX "ScannedDocument_userId_idx" ON "ScannedDocument"("userId");

-- CreateIndex
CREATE INDEX "ScannedDocument_bookingId_idx" ON "ScannedDocument"("bookingId");

-- CreateIndex
CREATE INDEX "ScannedDocument_vehicleId_idx" ON "ScannedDocument"("vehicleId");

-- CreateIndex
CREATE INDEX "ScannedDocument_kind_createdAt_idx" ON "ScannedDocument"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: each kind is linked to exactly what it documents (src/lib/document-scan.ts).
ALTER TABLE "ScannedDocument" ADD CONSTRAINT "ScannedDocument_link_matches_kind" CHECK (
  ("kind" = 'LICENSE' AND "userId" IS NOT NULL AND "bookingId" IS NULL AND "vehicleId" IS NULL)
  OR ("kind" IN ('SIGNED_CONTRACT', 'CUSTOMER_INVOICE') AND "bookingId" IS NOT NULL AND "userId" IS NULL AND "vehicleId" IS NULL)
  OR ("kind" = 'SUPPLIER_INVOICE' AND "vehicleId" IS NOT NULL AND "userId" IS NULL AND "bookingId" IS NULL)
);

-- Hand-written: pages listing scans show the "Mettre à jour" banner (20261119200000_live_version).
CREATE TRIGGER "ScannedDocument_live_version" AFTER INSERT OR UPDATE OR DELETE ON "ScannedDocument" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
