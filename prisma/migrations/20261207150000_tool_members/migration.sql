CREATE TABLE "ToolMember" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "userId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ToolMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ToolMember_tokenHash_key" ON "ToolMember"("tokenHash");
CREATE UNIQUE INDEX "ToolMember_companyId_email_key" ON "ToolMember"("companyId", "email");
CREATE INDEX "ToolMember_userId_idx" ON "ToolMember"("userId");
ALTER TABLE "ToolMember" ADD CONSTRAINT "ToolMember_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ToolMember" ADD CONSTRAINT "ToolMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
