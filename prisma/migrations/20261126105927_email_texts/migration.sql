-- CreateTable
CREATE TABLE "EmailText" (
    "id" UUID NOT NULL,
    "locale" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedByName" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EmailText_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailText_locale_key_key" ON "EmailText"("locale", "key");

-- Hand-written: the email wording page shows the "Mettre à jour" banner (20261119200000_live_version).
CREATE TRIGGER "EmailText_live_version" AFTER INSERT OR UPDATE OR DELETE ON "EmailText" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
