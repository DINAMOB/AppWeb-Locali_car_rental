-- A vehicle retired from the fleet (rented before, so kept for its documents).
ALTER TABLE "Vehicle" ADD COLUMN "retiredAt" TIMESTAMPTZ(3);
