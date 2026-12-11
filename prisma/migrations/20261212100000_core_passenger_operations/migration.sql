-- Add evidence fields without reclassifying historical passenger outcomes.
ALTER TYPE "BookingStatus" ADD VALUE 'INTERRUPTED';
ALTER TYPE "WalkInJourneyStatus" ADD VALUE 'INTERRUPTED';
ALTER TYPE "NotificationType" ADD VALUE 'WAITLIST_EXPIRED';

ALTER TABLE "Trip"
  ADD COLUMN "serviceConfirmedFor" TIMESTAMP(3),
  ADD COLUMN "interruptedAt" TIMESTAMP(3);
ALTER TABLE "TripStop" ADD COLUMN "boardingStartedAt" TIMESTAMP(3);
ALTER TABLE "Booking"
  ADD COLUMN "checkedInById" TEXT,
  ADD COLUMN "outcomeReason" TEXT;
ALTER TABLE "WaitlistEntry"
  ADD COLUMN "promotedAt" TIMESTAMP(3),
  ADD COLUMN "outcomeReason" TEXT;
ALTER TABLE "WalkInIntent" ADD COLUMN "outcomeReason" TEXT;
ALTER TABLE "WalkInJourney"
  ADD COLUMN "boardedById" TEXT,
  ADD COLUMN "outcomeReason" TEXT;
