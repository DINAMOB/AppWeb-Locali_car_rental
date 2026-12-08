-- CreateTable
CREATE TABLE "VehicleOption" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "dailyRateCents" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingOption" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "optionId" UUID,
    "name" TEXT NOT NULL,
    "dailyRateCents" INTEGER NOT NULL,

    CONSTRAINT "BookingOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleOption_vehicleId_idx" ON "VehicleOption"("vehicleId");

-- CreateIndex
CREATE INDEX "BookingOption_bookingId_idx" ON "BookingOption"("bookingId");

-- AddForeignKey
ALTER TABLE "VehicleOption" ADD CONSTRAINT "VehicleOption_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingOption" ADD CONSTRAINT "BookingOption_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingOption" ADD CONSTRAINT "BookingOption_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "VehicleOption"("id") ON DELETE SET NULL ON UPDATE CASCADE;
