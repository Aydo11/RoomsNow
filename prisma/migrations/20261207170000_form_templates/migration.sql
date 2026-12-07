CREATE TABLE "FaFormTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FaFormTemplate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FaFormTemplate_companyId_name_idx" ON "FaFormTemplate"("companyId", "name");
