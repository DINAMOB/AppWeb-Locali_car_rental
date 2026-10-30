-- CreateEnum
CREATE TYPE "AppointmentKind" AS ENUM ('TECHNICAL_INSPECTION', 'INSURANCE', 'SERVICE', 'REPAIR', 'OTHER');

-- CreateTable
CREATE TABLE "VehicleAppointment" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "kind" "AppointmentKind" NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "notes" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleAppointment_vehicleId_startAt_idx" ON "VehicleAppointment"("vehicleId", "startAt");

-- AddForeignKey
ALTER TABLE "VehicleAppointment" ADD CONSTRAINT "VehicleAppointment_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAppointment" ADD CONSTRAINT "VehicleAppointment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express it): an appointment ends after it starts.
ALTER TABLE "VehicleAppointment" ADD CONSTRAINT "VehicleAppointment_endAt_after_startAt" CHECK ("endAt" > "startAt");
