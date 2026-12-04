-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "agencySignature" TEXT,
ADD COLUMN     "agencySignatureAt" TIMESTAMPTZ(3),
ADD COLUMN     "agencySignatureByName" TEXT;
