-- AlterTable
ALTER TABLE "Discount" ADD COLUMN     "announcedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "offersOptInAt" TIMESTAMPTZ(3);
