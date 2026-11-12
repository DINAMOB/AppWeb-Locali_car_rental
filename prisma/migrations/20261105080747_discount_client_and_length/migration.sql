-- AlterTable
ALTER TABLE "Discount" ADD COLUMN     "maxDays" INTEGER,
ADD COLUMN     "userId" UUID;

-- CreateIndex
CREATE INDEX "Discount_userId_idx" ON "Discount"("userId");

-- AddForeignKey
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints. Keep in line with src/lib/discount.ts.
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_maxDays_at_least_minDays" CHECK ("maxDays" >= "minDays");
