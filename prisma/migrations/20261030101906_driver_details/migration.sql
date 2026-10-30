-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "driverAddress" TEXT,
ADD COLUMN     "driverBirthDate" DATE,
ADD COLUMN     "driverLicenseNumber" TEXT,
ADD COLUMN     "driverName" TEXT,
ADD COLUMN     "expiresAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "addressLine" TEXT,
ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "licenseExpiresOn" DATE,
ADD COLUMN     "licenseIssuedOn" DATE,
ADD COLUMN     "postalCode" TEXT;
