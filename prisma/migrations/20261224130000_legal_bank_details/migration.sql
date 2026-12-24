-- Bank details printed on invoices still to pay (owner request 2026-12-24).
ALTER TABLE "LegalSettings" ADD COLUMN "bankBeneficiary" TEXT,
ADD COLUMN "bankIban" TEXT,
ADD COLUMN "bankBic" TEXT,
ADD COLUMN "bankIntermediaryBic" TEXT,
ADD COLUMN "bankReference" TEXT;
