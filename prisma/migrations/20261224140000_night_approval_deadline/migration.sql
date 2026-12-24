-- Night booking (D62): staff has one hour from the request to accept it (owner request 2026-12-24).
ALTER TABLE "Booking" ADD COLUMN "approvalDueAt" TIMESTAMPTZ(3);
