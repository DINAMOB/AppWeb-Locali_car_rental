-- A courtesy car lent without an end (SAV) used to hold its car for good: a booking planned later
-- (next week, next month) made the loan impossible (owner request, 2026-12-10). The loan now holds
-- the car until the next booking or appointment already planned when it was made (holdUntil,
-- null: none, held for good); the agency must have it back by then.
ALTER TABLE "Booking" ADD COLUMN     "holdUntil" TIMESTAMPTZ(3);

-- Hand-written (Prisma cannot express it), copy it if migrations are regenerated. Same rule as
-- in 20261008000000_init, with the open end read as holdUntil (NULL: unbounded).
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_no_overlap";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_no_overlap"
  EXCLUDE USING gist ("vehicleId" WITH =, tstzrange("startAt", COALESCE("endAt", "holdUntil"), '[)') WITH &&)
  WHERE ("status" IN ('PENDING', 'CONFIRMED'));

-- A hold only means something on an open end, and never ends before the loan starts.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_hold_only_open_end"
  CHECK ("holdUntil" IS NULL OR ("endAt" IS NULL AND "holdUntil" > "startAt"));
