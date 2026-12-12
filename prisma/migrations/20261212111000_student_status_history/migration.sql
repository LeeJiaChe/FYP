ALTER TYPE "NotificationType" ADD VALUE 'TRIP_UPDATED';
CREATE TABLE "StudentAccountStatusHistory" (
  "id" TEXT PRIMARY KEY,
  "studentId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL,
  "reason" TEXT NOT NULL CHECK (length(trim("reason")) >= 3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentAccountStatusHistory_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StudentAccountStatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "StudentAccountStatusHistory_studentId_createdAt_idx" ON "StudentAccountStatusHistory"("studentId", "createdAt");
ALTER TABLE "StudentAccountStatusHistory" ENABLE ROW LEVEL SECURITY;
