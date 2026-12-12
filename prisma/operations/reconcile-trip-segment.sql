-- Owner only, after the 17 migrations. Abort the whole repair on any drift.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL row_security = off;
LOCK TABLE public."TripSegment", public."TripStop" IN SHARE ROW EXCLUSIVE MODE;

DO $repair$
DECLARE
  segments constant oid := 'public."TripSegment"'::regclass;
  stops constant oid := 'public."TripStop"'::regclass;
  stop_keys smallint[];
  segment_keys smallint[];
  endpoint text;
  expected_name text;
  candidate record;
  matched boolean;
BEGIN
  IF (SELECT count(*) FROM pg_class
      WHERE oid IN (segments, stops) AND relkind = 'r' AND relpersistence = 'p'
        AND NOT relispartition AND NOT relhassubclass) <> 2 OR EXISTS (
    SELECT FROM (VALUES
      (segments, 'tripId', 'text'::regtype), (segments, 'fromTripStopId', 'uuid'::regtype),
      (segments, 'toTripStopId', 'uuid'::regtype), (stops, 'tripId', 'text'::regtype),
      (stops, 'id', 'uuid'::regtype)
    ) AS required(rel, col, typ)
    WHERE NOT EXISTS (
      SELECT FROM pg_attribute WHERE attrelid = rel AND attname = col
        AND atttypid = typ AND attnotnull AND NOT attisdropped AND attgenerated = ''
    )
  ) THEN
    RAISE EXCEPTION 'Unexpected TripSegment or TripStop definition';
  END IF;

  SELECT array_agg(attnum ORDER BY attname = 'id') INTO stop_keys
    FROM pg_attribute WHERE attrelid = stops AND attname IN ('tripId', 'id');
  IF NOT EXISTS (
    SELECT FROM pg_index WHERE indrelid = stops AND indisunique AND indimmediate
      AND indisvalid AND indisready AND indislive AND indpred IS NULL AND indexprs IS NULL
      AND indnkeyatts = 2 AND ARRAY[indkey[0], indkey[1]] = stop_keys
  ) THEN
    RAISE EXCEPTION 'Missing unique TripStop (tripId, id) index';
  END IF;

  IF EXISTS (
    SELECT FROM public."TripSegment" s
    LEFT JOIN public."TripStop" a ON (s."tripId", s."fromTripStopId") = (a."tripId", a.id)
    LEFT JOIN public."TripStop" b ON (s."tripId", s."toTripStopId") = (b."tripId", b.id)
    WHERE a.id IS NULL OR b.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Missing or cross-Trip segment endpoint';
  END IF;

  FOREACH endpoint IN ARRAY ARRAY['fromTripStopId', 'toTripStopId'] LOOP
    expected_name := CASE endpoint WHEN 'fromTripStopId' THEN 'TripSegment_from_same_trip_fkey'
                          ELSE 'TripSegment_to_same_trip_fkey' END;
    SELECT array_agg(attnum ORDER BY attname = endpoint) INTO segment_keys
      FROM pg_attribute WHERE attrelid = segments AND attname IN ('tripId', endpoint);

    -- Accept an equivalent name or reversed pair order. Never silently replace
    -- an incompatible, duplicate, deferrable or unvalidated constraint.
    FOR pass IN 1..2 LOOP
      matched := false;
      FOR candidate IN
        SELECT * FROM pg_constraint WHERE conrelid = segments AND
          (conname = expected_name OR (contype = 'f' AND conkey @> segment_keys))
      LOOP
        IF matched OR candidate.contype <> 'f' OR candidate.confrelid <> stops
          OR candidate.confupdtype <> 'c' OR candidate.confdeltype <> 'c'
          OR candidate.confmatchtype <> 's' OR candidate.condeferrable
          OR NOT candidate.convalidated OR NOT (
            (candidate.conkey = segment_keys AND candidate.confkey = stop_keys) OR
            (candidate.conkey = ARRAY[segment_keys[2], segment_keys[1]]
              AND candidate.confkey = ARRAY[stop_keys[2], stop_keys[1]])
          ) THEN
          RAISE EXCEPTION 'Unexpected constraint for %: %', endpoint, candidate.conname;
        END IF;
        matched := true;
      END LOOP;
      EXIT WHEN matched;
      IF pass = 2 THEN
        RAISE EXCEPTION 'Failed to verify %', expected_name;
      END IF;
      EXECUTE format('ALTER TABLE public."TripSegment" ADD CONSTRAINT %I
        FOREIGN KEY ("tripId", %I) REFERENCES public."TripStop" ("tripId", id)
        ON DELETE CASCADE ON UPDATE CASCADE', expected_name, endpoint);
    END LOOP;
  END LOOP;
END
$repair$;
COMMIT;
