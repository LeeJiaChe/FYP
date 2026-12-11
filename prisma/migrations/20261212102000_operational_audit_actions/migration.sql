ALTER TABLE "TripStatusHistory" ADD COLUMN "operationalAction" TEXT;
ALTER TABLE "TripStatusHistory" DROP CONSTRAINT "TripStatusHistory_transition_check";
ALTER TABLE "TripStatusHistory" ADD CONSTRAINT "TripStatusHistory_transition_check" CHECK (
  ("fromStatus" <> "toStatus" AND "operationalAction" IS NULL)
  OR (
    "fromStatus" = 'NOT_STARTED' AND "toStatus" = 'NOT_STARTED'
    AND "operationalAction" IS NOT NULL
    AND "operationalAction" IN ('SERVICE_CONFIRMED', 'ASSIGNMENT_CHANGED')
    AND "reason" IS NOT NULL AND length(trim("reason")) > 0
  )
);
