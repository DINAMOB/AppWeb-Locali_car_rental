-- The customer's signature on a condition report (D68), drawn on the agency's device or from the
-- account. One per version of the report: damage added afterwards asks for a new signature.
-- CreateTable
CREATE TABLE "InspectionSignature" (
    "id" UUID NOT NULL,
    "inspectionId" UUID NOT NULL,
    "signerId" UUID,
    "signerName" TEXT NOT NULL,
    "signedAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "digest" TEXT NOT NULL,
    "drawing" TEXT NOT NULL,
    "witnessName" TEXT,

    CONSTRAINT "InspectionSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InspectionSignature_inspectionId_digest_key" ON "InspectionSignature"("inspectionId", "digest");

-- AddForeignKey
ALTER TABLE "InspectionSignature" ADD CONSTRAINT "InspectionSignature_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSignature" ADD CONSTRAINT "InspectionSignature_signerId_fkey" FOREIGN KEY ("signerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

