-- Rental incidents declared by staff (D63, owner request 2026-12-24).
CREATE TYPE "IncidentKind" AS ENUM ('ACCIDENT', 'BREAKDOWN', 'THEFT');
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

CREATE TABLE "BookingIncident" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "kind" "IncidentKind" NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "place" TEXT,
    "description" TEXT NOT NULL,
    "thirdParty" TEXT,
    "policeReport" TEXT,
    "towed" BOOLEAN NOT NULL DEFAULT false,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),
    "closedByName" TEXT,
    "closingNote" TEXT,

    CONSTRAINT "BookingIncident_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BookingIncident_bookingId_idx" ON "BookingIncident"("bookingId");
CREATE INDEX "BookingIncident_status_occurredAt_idx" ON "BookingIncident"("status", "occurredAt");

ALTER TABLE "BookingIncident" ADD CONSTRAINT "BookingIncident_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookingIncident" ADD CONSTRAINT "BookingIncident_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Closed means its outcome is written: closedAt and closingNote together.
ALTER TABLE "BookingIncident" ADD CONSTRAINT "BookingIncident_closed_has_note"
  CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL AND "closingNote" IS NOT NULL));
