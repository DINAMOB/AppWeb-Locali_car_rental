-- Staff grades: OWNER above ADMIN, and per-area rights for each ADMIN.

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'OWNER';

-- CreateEnum
CREATE TYPE "AdminPermission" AS ENUM ('BOOKINGS', 'FLEET', 'PAYMENTS', 'CUSTOMERS', 'MARKETING', 'LEGAL', 'AUDIT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "adminPermissions" "AdminPermission"[] DEFAULT ARRAY[]::"AdminPermission"[];

-- Admins named before this change keep the access they had: every area.
UPDATE "User"
SET "adminPermissions" = ARRAY['BOOKINGS', 'FLEET', 'PAYMENTS', 'CUSTOMERS', 'MARKETING', 'LEGAL', 'AUDIT']::"AdminPermission"[]
WHERE "role" = 'ADMIN';
