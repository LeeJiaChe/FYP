ALTER TABLE "User" ADD COLUMN "disabledAt" TIMESTAMP(3),
  ADD COLUMN "accountStatusChangedById" TEXT,
  ADD COLUMN "accountStatusChangedAt" TIMESTAMP(3),
  ADD COLUMN "accountStatusReason" TEXT;
