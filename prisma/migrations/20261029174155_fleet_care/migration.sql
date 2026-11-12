-- CreateEnum
CREATE TYPE "InspectionKind" AS ENUM ('PICKUP', 'RETURN');

-- CreateEnum
CREATE TYPE "DamageSeverity" AS ENUM ('MINOR', 'MODERATE', 'MAJOR');

-- CreateTable
CREATE TABLE "Inspection" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "kind" "InspectionKind" NOT NULL,
    "mileageKm" INTEGER NOT NULL,
    "fuelEighths" INTEGER NOT NULL,
    "notes" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Damage" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "location" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "severity" "DamageSeverity" NOT NULL,
    "inspectionId" UUID,
    "repairId" UUID,
    "reportedById" UUID,
    "reportedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Damage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Repair" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "performedAt" TIMESTAMPTZ(3) NOT NULL,
    "description" TEXT NOT NULL,
    "garage" TEXT,
    "costCents" INTEGER,
    "mileageKm" INTEGER,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Repair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "inspectionId" UUID,
    "damageId" UUID,
    "repairId" UUID,
    "uploadedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Inspection_bookingId_kind_key" ON "Inspection"("bookingId", "kind");

-- CreateIndex
CREATE INDEX "Damage_vehicleId_reportedAt_idx" ON "Damage"("vehicleId", "reportedAt");

-- CreateIndex
CREATE INDEX "Repair_vehicleId_performedAt_idx" ON "Repair"("vehicleId", "performedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Photo_storageKey_key" ON "Photo"("storageKey");

-- CreateIndex
CREATE INDEX "Photo_inspectionId_idx" ON "Photo"("inspectionId");

-- CreateIndex
CREATE INDEX "Photo_damageId_idx" ON "Photo"("damageId");

-- CreateIndex
CREATE INDEX "Photo_repairId_idx" ON "Photo"("repairId");

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_repairId_fkey" FOREIGN KEY ("repairId") REFERENCES "Repair"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Damage" ADD CONSTRAINT "Damage_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repair" ADD CONSTRAINT "Repair_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repair" ADD CONSTRAINT "Repair_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_damageId_fkey" FOREIGN KEY ("damageId") REFERENCES "Damage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_repairId_fkey" FOREIGN KEY ("repairId") REFERENCES "Repair"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints. Keep them if migrations are squashed.
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_fuel_0_to_8" CHECK ("fuelEighths" BETWEEN 0 AND 8);
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_mileage_positive" CHECK ("mileageKm" >= 0);
ALTER TABLE "Repair" ADD CONSTRAINT "Repair_cost_positive" CHECK ("costCents" IS NULL OR "costCents" >= 0);
ALTER TABLE "Repair" ADD CONSTRAINT "Repair_mileage_positive" CHECK ("mileageKm" IS NULL OR "mileageKm" >= 0);
-- A photo belongs to exactly one inspection, damage or repair: never orphaned, never shared.
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_exactly_one_owner"
  CHECK (num_nonnulls("inspectionId", "damageId", "repairId") = 1);
