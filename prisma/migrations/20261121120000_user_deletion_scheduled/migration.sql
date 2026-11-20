-- Account deletion planned by the developer, 48 h after the warning email.
ALTER TABLE "User" ADD COLUMN "deletionScheduledAt" TIMESTAMPTZ(3);
