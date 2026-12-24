-- CreateEnum
CREATE TYPE "SiteMessageTone" AS ENUM ('INFO', 'SUCCESS', 'WARNING');

-- CreateEnum
CREATE TYPE "SiteTheme" AS ENUM ('NONE', 'CHRISTMAS', 'NEW_YEAR', 'EASTER', 'SUMMER', 'HALLOWEEN');

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "siteMessageEn" TEXT,
ADD COLUMN     "siteMessageFr" TEXT,
ADD COLUMN     "siteMessageTone" "SiteMessageTone" NOT NULL DEFAULT 'INFO',
ADD COLUMN     "siteMessageUntil" TIMESTAMPTZ(3),
ADD COLUMN     "siteTheme" "SiteTheme" NOT NULL DEFAULT 'NONE';
