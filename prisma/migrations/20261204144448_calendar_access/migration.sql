-- CreateTable
CREATE TABLE "CalendarAccessRequest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarAccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CalendarAccessRequest_userId_key" ON "CalendarAccessRequest"("userId");

-- AddForeignKey
ALTER TABLE "CalendarAccessRequest" ADD CONSTRAINT "CalendarAccessRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Shown on /admin/calendar: a new request brings the "Update" banner (LiveUpdates).
CREATE TRIGGER "CalendarAccessRequest_live_version" AFTER INSERT OR UPDATE OR DELETE ON "CalendarAccessRequest" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
