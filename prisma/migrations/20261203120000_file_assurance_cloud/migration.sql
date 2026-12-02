ALTER TABLE "FaSettings" ADD COLUMN "aiReading" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FaSettings" ADD COLUMN "weeklyRun" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FaSettings" ADD COLUMN "lastWeeklyAt" TIMESTAMP(3);

CREATE TABLE "FaConnection" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "accountEmail" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "folderId" TEXT,
    "connectedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FaConnection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FaConnection_companyId_provider_key" ON "FaConnection"("companyId", "provider");
