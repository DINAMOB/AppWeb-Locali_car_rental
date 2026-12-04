-- A courtesy car lent to the after-sales partner (SAV) may leave without a known return date
-- (meeting of 2026-12-04): endAt stays null until its reception sets the real end.
ALTER TABLE "Booking" ALTER COLUMN "endAt" DROP NOT NULL;

-- Hand-written (Prisma cannot express it), copy it if migrations are regenerated: only a courtesy
-- booking still waiting or out may have no end. A finished booking always has one.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_open_end_sav"
  CHECK ("endAt" IS NOT NULL OR ("billedToPartner" AND "status" IN ('PENDING', 'CONFIRMED', 'CANCELLED')));

-- Booking_no_overlap needs no change: tstzrange("startAt", NULL) is unbounded, so an open-ended
-- courtesy booking overlaps everything after its start and blocks the car until it is closed.
