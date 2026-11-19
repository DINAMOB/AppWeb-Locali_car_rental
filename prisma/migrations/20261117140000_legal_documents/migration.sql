-- Legal documents edited from /admin/legal: publisher details (one row) and published CGL versions.

-- CreateTable
CREATE TABLE "LegalSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "companyName" TEXT,
    "legalForm" TEXT,
    "address" TEXT,
    "registration" TEXT,
    "vatNumber" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "publicationDirector" TEXT,
    "mediatorName" TEXT,
    "mediatorWebsite" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedByName" TEXT,

    CONSTRAINT "LegalSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TermsVersion" (
    "id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "draft" BOOLEAN NOT NULL,
    "content" JSONB NOT NULL,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedById" UUID,
    "publishedByName" TEXT NOT NULL,

    CONSTRAINT "TermsVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TermsVersion_version_key" ON "TermsVersion"("version");

-- CreateIndex
CREATE INDEX "TermsVersion_publishedAt_idx" ON "TermsVersion"("publishedAt");

-- AddForeignKey
ALTER TABLE "TermsVersion" ADD CONSTRAINT "TermsVersion_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One row only (written by hand: Prisma cannot express it).
ALTER TABLE "LegalSettings" ADD CONSTRAINT "LegalSettings_single_row" CHECK ("id" = 1);
