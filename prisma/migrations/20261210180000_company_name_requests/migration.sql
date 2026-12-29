-- A provider's requested company name, waiting for admin approval.
ALTER TABLE "Company" ADD COLUMN "pendingName" TEXT,
ADD COLUMN "pendingNameAt" TIMESTAMP(3),
ADD COLUMN "pendingNameBy" TEXT;
