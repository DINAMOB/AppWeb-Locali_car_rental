-- CreateEnum
CREATE TYPE "ProblemReportStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'FIXED');

-- AlterEnum: the developer is a role of its own, outside the back office.
ALTER TYPE "Role" ADD VALUE 'DEVELOPER';

-- CreateTable
CREATE TABLE "ProblemReport" (
    "id" UUID NOT NULL,
    "reporterId" UUID,
    "reporterName" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "context" TEXT,
    "status" "ProblemReportStatus" NOT NULL DEFAULT 'NEW',
    "devNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ProblemReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProblemReport_status_createdAt_idx" ON "ProblemReport"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Live updates (migration 20261119200000_live_version): the developer space refreshes on a new report.
CREATE TRIGGER "ProblemReport_live_version" AFTER INSERT OR UPDATE OR DELETE ON "ProblemReport" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
