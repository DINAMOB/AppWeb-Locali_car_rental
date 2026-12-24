-- Special rights given to a team member by the developer (D64): deleting a booking for good.
CREATE TYPE "SpecialGrant" AS ENUM ('DELETE_BOOKINGS');

ALTER TABLE "User" ADD COLUMN "specialGrants" "SpecialGrant"[] NOT NULL DEFAULT ARRAY[]::"SpecialGrant"[];
