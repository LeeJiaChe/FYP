ALTER TABLE "Booking" ADD COLUMN "identityCardVerifiedAt" TIMESTAMP(3),
  ADD CONSTRAINT "Booking_visual_card_evidence_check" CHECK (
    "identityCardVerifiedAt" IS NULL OR (
      "checkInMethod" IS NOT DISTINCT FROM 'MANUAL' AND "checkedInAt" IS NOT NULL
      AND "checkedInById" IS NOT NULL AND "identityCardVerifiedAt" = "checkedInAt"
    )
  );
ALTER TABLE "WalkInJourney" ADD COLUMN "identityCardVerifiedAt" TIMESTAMP(3),
  ADD CONSTRAINT "WalkInJourney_visual_card_evidence_check" CHECK (
    "identityCardVerifiedAt" IS NULL OR (
      "boardingMethod" = 'MANUAL' AND "boardedById" IS NOT NULL AND "identityCardVerifiedAt" = "boardedAt"
    )
  );
ALTER TABLE "TripStatusHistory" ADD COLUMN "affectedTripStopId" UUID,
  ADD COLUMN "progressBefore" JSONB, ADD COLUMN "progressAfter" JSONB,
  ADD CONSTRAINT "TripStatusHistory_affected_stop_fkey"
    FOREIGN KEY ("tripId", "affectedTripStopId") REFERENCES "TripStop"("tripId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TripStatusHistory" DROP CONSTRAINT "TripStatusHistory_transition_check";
ALTER TABLE "TripStatusHistory" ADD CONSTRAINT "TripStatusHistory_transition_check" CHECK (
  (
    (("fromStatus" <> "toStatus" AND "operationalAction" IS NULL) OR (
      "fromStatus" = 'NOT_STARTED' AND "toStatus" = 'NOT_STARTED'
      AND "operationalAction" IS NOT NULL AND "operationalAction" IN ('SERVICE_CONFIRMED', 'ASSIGNMENT_CHANGED')
      AND "reason" IS NOT NULL AND length(trim("reason")) > 0
    )) AND "affectedTripStopId" IS NULL AND "progressBefore" IS NULL AND "progressAfter" IS NULL
  ) OR (
    "operationalAction" IS NOT DISTINCT FROM 'ARRIVAL_CORRECTED'
    AND "fromStatus" = 'DEPARTED' AND "toStatus" = 'DEPARTED'
    AND "affectedTripStopId" IS NOT NULL AND "progressBefore" IS NOT NULL AND "progressAfter" IS NOT NULL
    AND "reason" IS NOT NULL AND length(trim("reason")) >= 10
  )
);
