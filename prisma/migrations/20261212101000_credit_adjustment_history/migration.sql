ALTER TYPE "NotificationType" ADD VALUE 'CREDIT_RECOVERED';
ALTER TABLE "User" ADD COLUMN "creditRecoveryCursor" TIMESTAMP(3);

CREATE TABLE "CreditAdjustment" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "balance" INTEGER NOT NULL CHECK ("balance" BETWEEN 0 AND 100),
  "actorId" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreditAdjustment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreditAdjustment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CreditAdjustment_sourceKey_key" ON "CreditAdjustment"("sourceKey");
CREATE INDEX "CreditAdjustment_studentId_occurredAt_idx" ON "CreditAdjustment"("studentId", "occurredAt");
ALTER TABLE "CreditAdjustment" ENABLE ROW LEVEL SECURITY;
