CREATE TABLE "FaSettings" (
    "companyId" TEXT NOT NULL,
    "thresholds" JSONB NOT NULL DEFAULT '{}',
    "columns" JSONB NOT NULL DEFAULT '{}',
    "workerUsers" JSONB NOT NULL DEFAULT '{}',
    "retentionYears" INTEGER NOT NULL DEFAULT 7,
    "replyTo" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FaSettings_pkey" PRIMARY KEY ("companyId")
);

CREATE TABLE "FaRun" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestDate" TIMESTAMP(3),
    "claimStart" TIMESTAMP(3),
    "claimEnd" TIMESTAMP(3),
    "result" JSONB NOT NULL,
    "major" INTEGER NOT NULL DEFAULT 0,
    "high" INTEGER NOT NULL DEFAULT 0,
    "medium" INTEGER NOT NULL DEFAULT 0,
    "ok" INTEGER NOT NULL DEFAULT 0,
    "filesChecked" INTEGER NOT NULL DEFAULT 0,
    "filesSkipped" INTEGER NOT NULL DEFAULT 0,
    "signedOffById" TEXT,
    "signedOffAt" TIMESTAMP(3),
    "signOffNote" TEXT,
    CONSTRAINT "FaRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FaRun_companyId_createdAt_idx" ON "FaRun"("companyId", "createdAt");

CREATE TABLE "FaAction" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "residentRef" TEXT NOT NULL,
    "residentLabel" TEXT NOT NULL,
    "worker" TEXT NOT NULL,
    "assigneeUserId" TEXT,
    "severity" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "explanation" TEXT,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FaAction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FaAction_companyId_status_idx" ON "FaAction"("companyId", "status");
CREATE INDEX "FaAction_companyId_runId_idx" ON "FaAction"("companyId", "runId");
CREATE INDEX "FaAction_companyId_assigneeUserId_idx" ON "FaAction"("companyId", "assigneeUserId");

CREATE TABLE "FaAudit" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prevHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    CONSTRAINT "FaAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FaAudit_companyId_createdAt_idx" ON "FaAudit"("companyId", "createdAt");

-- The audit trail is append-only: block edits and deletes at the database.
-- Deleting a whole provider's data goes through fa_audit_purge() instead.
CREATE OR REPLACE FUNCTION fa_audit_no_change() RETURNS trigger AS $$
BEGIN
  IF current_setting('roomsnow.fa_purge', true) = 'on' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'File Assurance audit entries cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fa_audit_append_only BEFORE UPDATE OR DELETE ON "FaAudit" FOR EACH ROW EXECUTE FUNCTION fa_audit_no_change();
