-- AlterTable
ALTER TABLE "User" ADD COLUMN     "licenseVerifiedById" UUID;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_licenseVerifiedById_fkey" FOREIGN KEY ("licenseVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
