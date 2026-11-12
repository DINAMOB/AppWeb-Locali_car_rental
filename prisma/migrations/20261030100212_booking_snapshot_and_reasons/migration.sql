-- Booking: rate and deposit frozen at booking time, staff cancellation reason.
ALTER TABLE "Booking" ADD COLUMN "cancelNote" TEXT,
ADD COLUMN "cancelReason" TEXT,
ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
ADD COLUMN "dailyRateCents" INTEGER,
ADD COLUMN "depositCents" INTEGER;

-- Existing bookings: best available value is the vehicle's current rate and deposit.
UPDATE "Booking" b
SET "dailyRateCents" = v."dailyRateCents", "depositCents" = v."depositCents"
FROM "Vehicle" v
WHERE v."id" = b."vehicleId";

ALTER TABLE "Booking" ALTER COLUMN "dailyRateCents" SET NOT NULL,
ALTER COLUMN "depositCents" SET NOT NULL;

-- User: verifier's name copied next to the verification (proof kept if the staff account goes).
ALTER TABLE "User" ADD COLUMN "licenseVerifiedByName" TEXT;

UPDATE "User" u
SET "licenseVerifiedByName" = a."name"
FROM "User" a
WHERE a."id" = u."licenseVerifiedById";

-- Google OAuth tokens: never used after sign-in, no longer stored (src/lib/auth.ts). Erase
-- the ones already saved (minimisation, docs/legal.md section 3).
UPDATE "Account"
SET "accessToken" = NULL, "refreshToken" = NULL, "idToken" = NULL,
    "accessTokenExpiresAt" = NULL, "refreshTokenExpiresAt" = NULL
WHERE "providerId" <> 'credential';
