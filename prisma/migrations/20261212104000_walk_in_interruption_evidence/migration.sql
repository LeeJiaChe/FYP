-- Preserve the alighting proof on completion and require a distinct reason on interruption.
ALTER TABLE "WalkInJourney" DROP CONSTRAINT "WalkInJourney_alighting_evidence_check";
ALTER TABLE "WalkInJourney" ADD CONSTRAINT "WalkInJourney_alighting_evidence_check" CHECK (
  ("actualAlightedAt" IS NULL AND "alightingMethod" IS NULL AND "status" = 'BOARDED')
  OR ("actualAlightedAt" IS NOT NULL AND "alightingMethod" IS NOT NULL AND "status" = 'COMPLETED' AND "actualAlightedAt" >= "boardedAt")
  OR ("actualAlightedAt" IS NULL AND "alightingMethod" IS NULL AND "status" = 'INTERRUPTED'
      AND "outcomeReason" IS NOT NULL AND length(trim("outcomeReason")) > 0)
);
