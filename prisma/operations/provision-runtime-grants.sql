-- One-time, owner-approved installation on the reconciled database.
-- Requires confirmation that no API consumer relies on the affected grants.
-- Both roles must be new. Set the login password privately after verification.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog;

CREATE ROLE fyp_app_runtime NOLOGIN;
CREATE ROLE fyp_runtime_login LOGIN INHERIT IN ROLE fyp_app_runtime;
GRANT USAGE ON SCHEMA public TO fyp_app_runtime;

DO $guard$
BEGIN
  IF EXISTS (SELECT FROM pg_roles r WHERE rolname IN ('fyp_runtime_login','fyp_app_runtime')
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
        OR has_database_privilege(r.oid, current_database(), 'CREATE')
        OR EXISTS (SELECT FROM pg_namespace n WHERE has_schema_privilege(r.oid,n.oid,'CREATE'))
        OR EXISTS (SELECT FROM pg_roles p WHERE p.oid <> r.oid
          AND p.rolname <> 'fyp_app_runtime' AND pg_has_role(r.oid,p.oid,'MEMBER'))))
    OR NOT pg_has_role('fyp_runtime_login','fyp_app_runtime','USAGE')
    OR EXISTS (SELECT FROM pg_policies WHERE schemaname = 'public')
    OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace
               AND relkind NOT IN ('r','i'))
    OR (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace
        AND relkind = 'r' AND relowner = current_user::regrole) <> 28
    OR (SELECT count(*) FROM public._prisma_migrations
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) <> 17
    OR (SELECT count(*) FROM public._prisma_migrations) <> 17 THEN
    RAISE EXCEPTION 'Unexpected roles, ownership, policies, public objects or migration history';
  END IF;
END
$guard$;

-- Policies scope access to the application server. Grants limit verbs and columns.
-- Prisma enforces end-user and object authorization in the application.
ALTER TABLE public."Booking" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Booking" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Booking" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("actualAlightedAt", "alightingMethod", "checkInMethod", "checkedInAt", "checkedInById", "identityCardVerifiedAt", "outcomeReason", "status", "updatedAt") ON TABLE public."Booking" TO fyp_app_runtime;

ALTER TABLE public."Bus" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Bus" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Bus" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT ("deletedAt", "id", "plateNumber", "seatedCapacity", "standingCapacity", "status"), INSERT ("deletedAt", "id", "plateNumber", "seatedCapacity", "standingCapacity", "status"), UPDATE ("deletedAt", "plateNumber", "seatedCapacity", "standingCapacity", "status") ON TABLE public."Bus" TO fyp_app_runtime;

ALTER TABLE public."CreditAdjustment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."CreditAdjustment" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."CreditAdjustment" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON TABLE public."CreditAdjustment" TO fyp_app_runtime;

ALTER TABLE public."EmailVerificationToken" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."EmailVerificationToken" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."EmailVerificationToken" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("consumedAt") ON TABLE public."EmailVerificationToken" TO fyp_app_runtime;

ALTER TABLE public."ExternalAuthIdentity" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ExternalAuthIdentity" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."ExternalAuthIdentity" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON TABLE public."ExternalAuthIdentity" TO fyp_app_runtime;

ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Notification" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Notification" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("isRead") ON TABLE public."Notification" TO fyp_app_runtime;

ALTER TABLE public."PasswordResetToken" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."PasswordResetToken" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."PasswordResetToken" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("consumedAt") ON TABLE public."PasswordResetToken" TO fyp_app_runtime;

ALTER TABLE public."PenaltyAppeal" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."PenaltyAppeal" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."PenaltyAppeal" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("adminComment", "resolvedAt", "reviewedByAdminId", "status") ON TABLE public."PenaltyAppeal" TO fyp_app_runtime;

ALTER TABLE public."Penalty" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Penalty" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Penalty" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("status") ON TABLE public."Penalty" TO fyp_app_runtime;

ALTER TABLE public."ReservedSeatSegment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ReservedSeatSegment" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."ReservedSeatSegment" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON TABLE public."ReservedSeatSegment" TO fyp_app_runtime;

ALTER TABLE public."RouteStop" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."RouteStop" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."RouteStop" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON TABLE public."RouteStop" TO fyp_app_runtime;

ALTER TABLE public."Route" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Route" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Route" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT ("createdAt", "deletedAt", "direction", "id", "lineId", "name", "updatedAt"), INSERT ("createdAt", "deletedAt", "direction", "id", "lineId", "name", "updatedAt"), UPDATE ("deletedAt", "direction", "lineId", "name", "updatedAt") ON TABLE public."Route" TO fyp_app_runtime;

ALTER TABLE public."ServiceBlock" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ServiceBlock" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."ServiceBlock" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON TABLE public."ServiceBlock" TO fyp_app_runtime;

ALTER TABLE public."ServiceLine" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ServiceLine" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."ServiceLine" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("code", "name", "updatedAt") ON TABLE public."ServiceLine" TO fyp_app_runtime;

ALTER TABLE public."StandingSegmentClaim" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."StandingSegmentClaim" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."StandingSegmentClaim" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON TABLE public."StandingSegmentClaim" TO fyp_app_runtime;

ALTER TABLE public."Stop" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Stop" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Stop" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("code", "deletedAt", "latitude", "longitude", "name", "updatedAt") ON TABLE public."Stop" TO fyp_app_runtime;

ALTER TABLE public."StudentAccountStatusHistory" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."StudentAccountStatusHistory" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."StudentAccountStatusHistory" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON TABLE public."StudentAccountStatusHistory" TO fyp_app_runtime;

ALTER TABLE public."TripLocationSample" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."TripLocationSample" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."TripLocationSample" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON TABLE public."TripLocationSample" TO fyp_app_runtime;

ALTER TABLE public."TripSeat" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."TripSeat" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."TripSeat" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON TABLE public."TripSeat" TO fyp_app_runtime;

ALTER TABLE public."TripSegment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."TripSegment" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."TripSegment" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
-- SELECT FOR UPDATE for standing admission requires one updatable column.
GRANT SELECT, INSERT, UPDATE ("id"), DELETE ON TABLE public."TripSegment" TO fyp_app_runtime;

ALTER TABLE public."TripStatusHistory" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."TripStatusHistory" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."TripStatusHistory" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON TABLE public."TripStatusHistory" TO fyp_app_runtime;

ALTER TABLE public."TripStop" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."TripStop" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."TripStop" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("actualArrival", "actualDeparture", "boardingStartedAt", "passedAt", "boardingDeadline", "plannedArrival", "plannedDeparture"), DELETE ON TABLE public."TripStop" TO fyp_app_runtime;

ALTER TABLE public."Trip" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."Trip" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."Trip" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("blockId", "blockSequence", "boardingDeadline", "busId", "delayMinutes", "delayReason", "departureTime", "driverId", "estimatedArrivalTime", "interruptedAt", "routeId", "seatedCapacity", "serviceConfirmedFor", "standingCapacity", "status", "updatedAt") ON TABLE public."Trip" TO fyp_app_runtime;

ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."User" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."User" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("accountStatusChangedAt", "accountStatusChangedById", "accountStatusReason", "creditRecoveryCursor", "creditScore", "disabledAt", "emailVerifiedAt", "email", "name", "passwordHash", "sessionVersion", "studentIdentityAssurance", "studentId", "updatedAt") ON TABLE public."User" TO fyp_app_runtime;

ALTER TABLE public."WaitlistEntry" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."WaitlistEntry" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."WaitlistEntry" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("outcomeReason", "promotedAt", "promotedBookingId", "status", "updatedAt") ON TABLE public."WaitlistEntry" TO fyp_app_runtime;

ALTER TABLE public."WalkInIntent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."WalkInIntent" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."WalkInIntent" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("expiresAt", "outcomeReason", "status", "updatedAt") ON TABLE public."WalkInIntent" TO fyp_app_runtime;

ALTER TABLE public."WalkInJourney" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."WalkInJourney" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY fyp_app_runtime_access ON public."WalkInJourney" FOR ALL TO fyp_app_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ("actualAlightedAt", "alightingMethod", "outcomeReason", "status", "updatedAt") ON TABLE public."WalkInJourney" TO fyp_app_runtime;

ALTER TABLE public."_prisma_migrations" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."_prisma_migrations" FROM PUBLIC, anon, authenticated, service_role;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT FROM pg_class t CROSS JOIN pg_roles r
    WHERE t.relnamespace = 'public'::regnamespace AND t.relkind = 'r'
      AND r.rolname IN ('anon','authenticated','service_role','fyp_runtime_login')
      AND (NOT t.relrowsecurity
        OR has_table_privilege(r.oid,t.oid,'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        OR has_any_column_privilege(r.oid,t.oid,'REFERENCES')
        OR CASE WHEN r.rolname = 'fyp_runtime_login' AND t.relname <> '_prisma_migrations'
          THEN NOT has_any_column_privilege(r.oid,t.oid,'SELECT')
          ELSE has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE')
            OR has_table_privilege(r.oid,t.oid,'DELETE') END)
  ) OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
        AND roles = '{fyp_app_runtime}' AND cmd = 'ALL') <> 27
    OR has_column_privilege('fyp_runtime_login','public."Bus"','assigned_driver_id','SELECT,INSERT,UPDATE')
    OR has_column_privilege('fyp_runtime_login','public."Route"','defaultDriverId','SELECT,INSERT,UPDATE')
  THEN
    RAISE EXCEPTION 'Unexpected effective application, API or migration privileges';
  END IF;
END
$verify$;
COMMIT;
