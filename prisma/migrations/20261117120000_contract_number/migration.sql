-- Contract number CTR-YYYY-NNNNNN, continuous per agency year (La Réunion, UTC+4), like invoices.

-- CreateTable
CREATE TABLE "ContractCounter" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "ContractCounter_pkey" PRIMARY KEY ("year")
);

-- AddColumn, nullable until existing contracts are numbered
ALTER TABLE "RentalContract" ADD COLUMN "number" TEXT;

-- Existing contracts: numbered in creation order within their agency year.
WITH numbered AS (
    SELECT
        "id",
        EXTRACT(YEAR FROM "createdAt" AT TIME ZONE 'Indian/Reunion')::INTEGER AS "year",
        ROW_NUMBER() OVER (
            PARTITION BY EXTRACT(YEAR FROM "createdAt" AT TIME ZONE 'Indian/Reunion')
            ORDER BY "createdAt", "id"
        ) AS "n"
    FROM "RentalContract"
)
UPDATE "RentalContract" AS c
SET "number" = 'CTR-' || numbered."year" || '-' || LPAD(numbered."n"::TEXT, 6, '0')
FROM numbered
WHERE c."id" = numbered."id";

-- Counters carry on from the last number given above.
INSERT INTO "ContractCounter" ("year", "last")
SELECT
    EXTRACT(YEAR FROM "createdAt" AT TIME ZONE 'Indian/Reunion')::INTEGER,
    COUNT(*)
FROM "RentalContract"
GROUP BY 1;

ALTER TABLE "RentalContract" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "RentalContract_number_key" ON "RentalContract"("number");
