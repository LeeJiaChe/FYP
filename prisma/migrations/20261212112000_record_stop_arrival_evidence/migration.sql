ALTER TABLE "TripStatusHistory" DROP CONSTRAINT "TripStatusHistory_transition_check";
ALTER TABLE "TripStatusHistory" ADD CONSTRAINT "TripStatusHistory_transition_check" CHECK (
  (
    (("fromStatus" <> "toStatus" AND "operationalAction" IS NULL) OR (
      "fromStatus" = 'NOT_STARTED' AND "toStatus" = 'NOT_STARTED'
      AND "operationalAction" IS NOT NULL AND "operationalAction" IN ('SERVICE_CONFIRMED', 'ASSIGNMENT_CHANGED')
      AND "reason" IS NOT NULL AND length(trim("reason")) > 0
    )) AND "affectedTripStopId" IS NULL AND "progressBefore" IS NULL AND "progressAfter" IS NULL
  ) OR (
    "fromStatus" = 'DEPARTED' AND "toStatus" = 'DEPARTED'
    AND "affectedTripStopId" IS NOT NULL AND "progressBefore" IS NOT NULL AND "progressAfter" IS NOT NULL
    AND (
      "operationalAction" IS NOT DISTINCT FROM 'STOP_ARRIVED'
      OR ("operationalAction" IS NOT DISTINCT FROM 'ARRIVAL_CORRECTED' AND "reason" IS NOT NULL AND length(trim("reason")) >= 10)
    )
  )
);
