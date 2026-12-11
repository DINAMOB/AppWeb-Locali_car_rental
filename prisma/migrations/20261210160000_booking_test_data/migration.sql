-- Test data mark on one booking (D48): a test booking taken on a real customer or a real car can
-- be purged on its own, without the account or the car.
ALTER TABLE "Booking" ADD COLUMN     "isTestData" BOOLEAN NOT NULL DEFAULT false;
