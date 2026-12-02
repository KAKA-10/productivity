ALTER TABLE "FireSafetyAudit"
ADD COLUMN "status" TEXT NOT NULL DEFAULT 'draft',
ADD COLUMN "submittedAt" TIMESTAMP(3);

CREATE TABLE "ClientOshAuditSubmission" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "responses" TEXT NOT NULL DEFAULT '{}',
    "findings" TEXT NOT NULL DEFAULT '{}',
    "cycleYear" TEXT NOT NULL,
    "clientSignerId" TEXT,
    "clientSignerName" TEXT,
    "clientSignerRole" TEXT,
    "clientAttestedAt" TIMESTAMP(3),
    "clientDeclaration" BOOLEAN NOT NULL DEFAULT false,
    "signatureData" BYTEA,
    "signatureMimeType" TEXT,
    "signatureName" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientOshAuditSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ClientOshAuditVersion" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientOshAuditVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ClientOshAuditSubmission_reference_key"
ON "ClientOshAuditSubmission"("reference");
CREATE UNIQUE INDEX "ClientOshAuditSubmission_branchId_cycleYear_key"
ON "ClientOshAuditSubmission"("branchId", "cycleYear");
CREATE INDEX "ClientOshAuditSubmission_organisationId_branchId_status_idx"
ON "ClientOshAuditSubmission"("organisationId", "branchId", "status");
CREATE INDEX "ClientOshAuditSubmission_userId_updatedAt_idx"
ON "ClientOshAuditSubmission"("userId", "updatedAt");
CREATE UNIQUE INDEX "ClientOshAuditVersion_submissionId_version_key"
ON "ClientOshAuditVersion"("submissionId", "version");

ALTER TABLE "ClientOshAuditSubmission"
ADD CONSTRAINT "ClientOshAuditSubmission_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientOshAuditSubmission"
ADD CONSTRAINT "ClientOshAuditSubmission_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientOshAuditSubmission"
ADD CONSTRAINT "ClientOshAuditSubmission_branchId_fkey"
FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientOshAuditSubmission"
ADD CONSTRAINT "ClientOshAuditSubmission_clientSignerId_fkey"
FOREIGN KEY ("clientSignerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClientOshAuditVersion"
ADD CONSTRAINT "ClientOshAuditVersion_submissionId_fkey"
FOREIGN KEY ("submissionId") REFERENCES "ClientOshAuditSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientOshAuditVersion"
ADD CONSTRAINT "ClientOshAuditVersion_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
