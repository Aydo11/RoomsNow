CREATE TABLE "FaCreditTx" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "ref" TEXT,
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FaCreditTx_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FaCreditTx_ref_key" ON "FaCreditTx"("ref");
CREATE INDEX "FaCreditTx_companyId_createdAt_idx" ON "FaCreditTx"("companyId", "createdAt");
