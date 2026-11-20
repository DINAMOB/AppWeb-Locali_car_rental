-- AlterTable
ALTER TABLE "User" ADD COLUMN     "staffRoleId" UUID;

-- CreateTable
CREATE TABLE "StaffRole" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" "AdminPermission"[] DEFAULT ARRAY[]::"AdminPermission"[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffRole_name_key" ON "StaffRole"("name");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_staffRoleId_fkey" FOREIGN KEY ("staffRoleId") REFERENCES "StaffRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

