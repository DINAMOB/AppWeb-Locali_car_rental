-- Test data mark (D48): only a marked customer or vehicle can be purged completely.
ALTER TABLE "User" ADD COLUMN     "isTestData" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "isTestData" BOOLEAN NOT NULL DEFAULT false;
