-- One signature per party and contract version (a double click could record two).
-- Keep the earliest of any existing duplicates before adding the constraint.
DELETE FROM "ContractSignature" a
USING "ContractSignature" b
WHERE a."contractId" = b."contractId"
  AND a."role" = b."role"
  AND a."digest" = b."digest"
  AND (a."signedAt", a."id") > (b."signedAt", b."id");

-- DropIndex (covered by the unique index, which starts with contractId)
DROP INDEX "ContractSignature_contractId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "ContractSignature_contractId_role_digest_key" ON "ContractSignature"("contractId", "role", "digest");
