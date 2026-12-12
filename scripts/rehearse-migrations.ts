import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

import { RESTORE_DATABASE, UPGRADE_DATABASE } from "../src/shared/db/disposable-fixture";
import { runFixtureCommand, withDisposablePostgres } from "./disposable-postgres";
import { verifyTestDatabaseEnvironment } from "./verify-test-database";

const prismaCli = "node_modules/prisma/build/index.js";
const history = 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL';
const completedChecksums = `SELECT migration_name || ':' || checksum FROM "_prisma_migrations"
  WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
const legacyConstraints = `SELECT conname || ':' || pg_get_constraintdef(oid) FROM pg_constraint
  WHERE conname IN ('Route_defaultDriverId_fkey', 'Bus_assigned_driver_id_fkey') ORDER BY conname`;
const reconciliation = readFileSync("prisma/operations/reconcile-legacy-route.sql", "utf8");
const segmentRepair = readFileSync("prisma/operations/reconcile-trip-segment.sql", "utf8");
const runtimeGrants = readFileSync("prisma/operations/provision-runtime-grants.sql", "utf8");
const protection = `SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace
  AND relname IN ('EmailVerificationToken', 'PasswordResetToken', 'ExternalAuthIdentity', 'StudentAccountStatusHistory') AND relrowsecurity`;
const preserved = `SELECT jsonb_build_object(
  'users', (SELECT jsonb_agg(to_jsonb(u)-'emailVerifiedAt'-'studentIdentityAssurance'-'creditRecoveryCursor'-'disabledAt'-'accountStatusChangedById'-'accountStatusChangedAt'-'accountStatusReason' ORDER BY id) FROM "User" u),
  'notice', (SELECT jsonb_agg(to_jsonb(n)-'contextPath' ORDER BY id) FROM "Notification" n),
  'trip', (SELECT jsonb_agg(to_jsonb(t)-'serviceConfirmedFor'-'interruptedAt' ORDER BY id) FROM "Trip" t),
  'stops', (SELECT jsonb_agg(to_jsonb(s)-'boardingStartedAt' ORDER BY id) FROM "TripStop" s),
  'segments', (SELECT jsonb_agg(s ORDER BY id) FROM "TripSegment" s),
  'booking', (SELECT jsonb_agg(to_jsonb(b)-'checkedInById'-'outcomeReason'-'identityCardVerifiedAt' ORDER BY id) FROM "Booking" b),
  'waitlist', (SELECT jsonb_agg(to_jsonb(w)-'promotedAt'-'outcomeReason' ORDER BY id) FROM "WaitlistEntry" w),
  'penalty', (SELECT jsonb_agg(p ORDER BY id) FROM "Penalty" p),
  'appeal', (SELECT jsonb_agg(a ORDER BY id) FROM "PenaltyAppeal" a),
  'routes', (SELECT jsonb_agg(r ORDER BY id) FROM "Route" r),
  'buses', (SELECT jsonb_agg(b ORDER BY id) FROM "Bus" b)
)`;
const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map(({ name }) => name).sort();

function expectedChecksums(count: number) {
  return migrations.slice(0, count).map((migration) => {
    const sql = readFileSync(path.join("prisma/migrations", migration, "migration.sql"));
    return `${migration}:${createHash("sha256").update(sql).digest("hex")}`;
  }).join("\n");
}

function compareSchema(environment: NodeJS.ProcessEnv, expectedExit: number) {
  const diff = spawnSync(process.execPath, [prismaCli, "migrate", "diff",
    "--from-schema-datasource", "prisma/schema.prisma", "--to-schema-datamodel",
    "prisma/schema.prisma", "--exit-code"], { env: environment, encoding: "utf8" });
  if (diff.status !== expectedExit) console.error(diff.stdout, diff.stderr.replace(/postgres(?:ql)?:\/\/[^\s]+/g, "[database URL]"));
  assert.equal(diff.status, expectedExit, "Unexpected Prisma schema comparison exit code");
  return diff.stdout;
}

async function checkUpgradeRuntime() {
  const fixture = await verifyTestDatabaseEnvironment(process.env, RESTORE_DATABASE);
  const runtimeUrl = process.env.FYP_RUNTIME_DATABASE_URL;
  assert.ok(runtimeUrl);
  const restricted = new URL(fixture.url);
  restricted.username = "fyp_runtime_login";
  restricted.password = new URL(runtimeUrl).password;
  assert.ok(restricted.toString() === runtimeUrl, "Runtime probe must target the verified restore socket");
  process.env.DATABASE_URL = runtimeUrl;
  const { prisma } = await import("../src/shared/db/prisma.server");
  const { authenticateWithPassword } = await import("../src/features/identity/application/password-login");
  const { passwordLoginStore } = await import("../src/features/identity/infrastructure/password-login.prisma.server");
  const { staffPasswordResetStore } = await import("../src/features/identity/infrastructure/staff-password-reset.prisma.server");
  const { canStudentIdentityAuthenticate } = await import("../src/features/identity/domain/email-verification");
  try {
    const [privileges] = await prisma.$queryRaw<Array<{ safe: boolean }>>`
      SELECT current_user = 'fyp_runtime_login' AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)
        AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
        AND NOT has_table_privilege(current_user, 'public."_prisma_migrations"', 'SELECT')
        AND has_column_privilege(current_user, 'public."TripSegment"', 'id', 'UPDATE')
        AND NOT has_column_privilege(current_user, 'public."TripSegment"', 'position', 'UPDATE')
        AS safe FROM pg_roles WHERE rolname = current_user
    `;
    assert.equal(privileges?.safe, true);
    await prisma.$transaction(async (transaction) => {
      const trip = await transaction.$queryRaw`SELECT id FROM "Trip" WHERE id = 'upgrade-trip' FOR UPDATE`;
      assert.ok(Array.isArray(trip) && trip.length === 1);
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fixture-runtime'))`;
    });
    const staff = await authenticateWithPassword({
      identifier: "driver@example.test", password: "synthetic",
      demoStudentPasswordLoginEnabled: false, store: passwordLoginStore,
      verifyPassword: async (_, hash) => hash === "fixture-driver",
    });
    assert.equal(staff.sessionVersion, 5);
    const student = await prisma.user.findUniqueOrThrow({ where: { id: "upgrade-student" } });
    assert.equal(student.sessionVersion, 4);
    assert.equal(canStudentIdentityAuthenticate({ assurance: student.studentIdentityAssurance,
      emailVerifiedAt: student.emailVerifiedAt, demoPasswordLoginEnabled: false }), false);
    assert.equal(canStudentIdentityAuthenticate({ assurance: student.studentIdentityAssurance,
      emailVerifiedAt: student.emailVerifiedAt, demoPasswordLoginEnabled: true }), true);
    const google = await prisma.user.create({ data: {
      name: "Synthetic Workspace Student", email: "google@student.tarc.edu.my", role: "STUDENT",
      studentIdentityAssurance: "GOOGLE_WORKSPACE_VERIFIED", emailVerifiedAt: new Date(),
      externalAuthIdentities: { create: { provider: "GOOGLE", providerSubject: "upgrade-synthetic-subject",
        emailAtLink: "google@student.tarc.edu.my" } },
    } });
    assert.equal(google.passwordHash, null);
    await assert.rejects(prisma.externalAuthIdentity.create({ data: {
      userId: student.id, provider: "GOOGLE", providerSubject: "upgrade-synthetic-subject", emailAtLink: student.email,
    } }), { code: "P2002" });
    const token = { email: staff.email, now: new Date(), expiresAt: new Date(Date.now() + 60_000), tokenHash: "a".repeat(64) };
    assert.ok(await staffPasswordResetStore.createIfEligible(token));
    assert.equal(await staffPasswordResetStore.createIfEligible({ ...token, email: student.email }), null);
    const verification = { userId: student.id, tokenHash: "b".repeat(64), expiresAt: token.expiresAt };
    await prisma.emailVerificationToken.create({ data: verification });
    await assert.rejects(prisma.emailVerificationToken.create({ data: verification }), { code: "P2002" });
    const { createRoute } = await import("../src/features/fleet/application/manage-topology");
    const line = await prisma.serviceLine.findFirstOrThrow({ orderBy: { id: "asc" } });
    const stops = await prisma.stop.findMany({ orderBy: { id: "asc" } });
    const route = await createRoute({ userId: "upgrade-admin", role: "ADMIN" }, {
      name: "Synthetic New Route", lineId: line.id, direction: "INBOUND",
      stops: stops.map((stop, index) => ({
        stopId: stop.id, travelDurationToNextMinutes: index === stops.length - 1 ? null : 10,
      })),
    });
    assert.ok(route.id);
    const { listStudentAccounts, readStudentAccount, setStudentAccountStatus } =
      await import("../src/features/identity/infrastructure/student-account.prisma.server");
    const admin = { userId: "upgrade-admin", role: "ADMIN" };
    assert.ok((await listStudentAccounts(admin, "", 1)).students.some(({ id }) => id === student.id));
    await setStudentAccountStatus(admin, student.id, false, "Disposable runtime suspension");
    await setStudentAccountStatus(admin, student.id, true, "Disposable runtime reactivation");
    const account = await readStudentAccount(admin, student.id);
    assert.equal(account.studentStatusHistory.length, 2);
    assert.equal(account.disabledAt, null);
    const { scheduleTrip, cancelTrip } = await import("../src/features/trips/application/schedule-trip");
    const { createReservedBooking } = await import("../src/features/bookings/application/reservations");
    const { createWalkInIntent, issueWalkInPass } = await import("../src/features/walk-ins/application/walk-ins");
    const { boardManually, boardWithPass, getDriverManifest, progressTrip } = await import("../src/features/boarding/application/boarding");
    const { reconcileDepartureReminders } = await import("../src/features/notifications/infrastructure/departure-reminders.prisma.server");
    const { readStopBoard } = await import("../src/features/stop-display/server");
    const driver = { userId: "upgrade-driver", role: "DRIVER" };
    const passenger = { userId: student.id, role: "STUDENT" };
    const standingPassenger = { userId: google.id, role: "STUDENT" };
    const bus = await prisma.bus.create({ data: {
      plateNumber: "RUNTIME-PROBE", status: "ACTIVE", seatedCapacity: 2, standingCapacity: 1,
    } });
    const now = new Date("2026-12-14T11:48:00+08:00");
    const departure = new Date("2026-12-14T12:00:00+08:00");
    const clock = { now: () => now };
    const trip = await scheduleTrip(admin, { routeId: route.id, busId: bus.id, driverId: driver.userId, departureTime: departure.toISOString() }, clock);
    const origin = trip.tripStops[0]!;
    const journey = { tripId: trip.id, boardingTripStopId: origin.id, dropOffTripStopId: trip.tripStops.at(-1)!.id };
    const booking = await createReservedBooking(passenger, journey, clock);
    const intent = await createWalkInIntent(standingPassenger, journey, clock);
    assert.equal(booking.seatNumber, 1);
    assert.equal(await reconcileDepartureReminders(now), 1);
    const board = await readStopBoard(stops[0]!.id, now);
    assert.ok(board.services.some(({ capacity }) => capacity?.seated === 1 && capacity.standing === 1));
    await progressTrip(driver, trip.id, { action: "START_BOARDING" }, clock);
    const reserved = await boardManually(driver, trip.id, { kind: "RESERVED", bookingId: booking.id, identityCardConfirmed: true }, clock);
    assert.equal(reserved.outcome, "BOARDED");
    const pass = await issueWalkInPass(standingPassenger, intent.id, clock);
    assert.equal((await boardWithPass(driver, trip.id, pass.token, clock)).outcome, "BOARDED");
    assert.equal((await getDriverManifest(driver, trip.id, clock)).manifest.filter(({ boarded }) => boarded).length, 2);
    await progressTrip(driver, trip.id, { action: "DEPART_CURRENT_STOP" }, { now: () => departure });
    await cancelTrip(admin, trip.id, { reason: "Synthetic restricted role service interruption" }, { now: () => departure });
    assert.equal((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status, "INTERRUPTED");
    assert.equal((await prisma.walkInJourney.findFirstOrThrow({ where: { tripId: trip.id } })).status, "INTERRUPTED");
    assert.equal((await readStopBoard(stops[0]!.id, departure)).services.length, 0);
    console.log("Narrow runtime verified: staff login, token uniqueness, transaction locks, new Route and Trip, reservation, reminder, card and signed boarding, manifest, interruption, Student status audit and anonymous stop board.");
  } finally {
    await prisma.$disconnect();
  }
}

function verifySegmentRepair(sql: (statement: string) => string) {
  const keys = `SELECT conname, oid, convalidated FROM pg_constraint
    WHERE conrelid = 'public."TripSegment"'::regclass AND contype = 'f'
      AND cardinality(conkey) = 2 ORDER BY conname`;
  const rows = 'SELECT md5(jsonb_agg(s ORDER BY id)::text) FROM "TripSegment" s';
  const before = sql(rows);
  const original = sql(keys);
  sql(segmentRepair);
  assert.equal(sql(keys), original);
  sql(`ALTER TABLE "TripSegment" RENAME CONSTRAINT "TripSegment_from_same_trip_fkey" TO equivalent;
       ALTER TABLE "TripSegment" DROP CONSTRAINT "TripSegment_to_same_trip_fkey";`);
  sql(segmentRepair);
  assert.match(sql(keys), /^TripSegment_to_same_trip_fkey\|\d+\|t\nequivalent\|\d+\|t$/);
  sql('ALTER TABLE "TripSegment" RENAME CONSTRAINT equivalent TO "TripSegment_from_same_trip_fkey"');

  // An incompatible second key must roll back the first addition as well.
  sql(`ALTER TABLE "TripSegment" DROP CONSTRAINT "TripSegment_from_same_trip_fkey",
       DROP CONSTRAINT "TripSegment_to_same_trip_fkey",
       ADD CONSTRAINT "TripSegment_to_same_trip_fkey" FOREIGN KEY ("tripId","toTripStopId")
         REFERENCES "TripStop" ("tripId",id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  const incompatible = sql(keys);
  assert.throws(() => sql(segmentRepair), /psql/);
  assert.equal(sql(keys), incompatible);
  sql('ALTER TABLE "TripSegment" DROP CONSTRAINT "TripSegment_to_same_trip_fkey"');
  sql(segmentRepair);
  const repaired = sql(keys);
  sql(segmentRepair);
  assert.equal(sql(keys), repaired);
  for (const endpoint of ["from", "to"]) {
    sql(`DO $test$
      DECLARE violated text;
      BEGIN
        UPDATE "TripSegment" s SET "${endpoint}TripStopId" =
          (SELECT id FROM "TripStop" t WHERE t."tripId" <> s."tripId" LIMIT 1)
          WHERE s.id = (SELECT id FROM "TripSegment" LIMIT 1);
        RAISE EXCEPTION 'Cross-Trip endpoint accepted';
      EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
        IF violated <> 'TripSegment_${endpoint}_same_trip_fkey' THEN RAISE; END IF;
      END $test$;`);
  }
  assert.equal(sql(rows), before);
  console.log("Both same-Trip keys verified, including rollback, repeat and cross-Trip rejection.");
}

function deployThrough(environment: NodeJS.ProcessEnv, count: number) {
  const staging = mkdtempSync("/tmp/fyp-migration-stage-");
  try {
    mkdirSync(path.join(staging, "migrations"));
    cpSync("prisma/schema.prisma", path.join(staging, "schema.prisma"));
    cpSync("prisma/migrations/migration_lock.toml", path.join(staging, "migrations", "migration_lock.toml"));
    for (const name of migrations.slice(0, count)) {
      cpSync(path.join("prisma/migrations", name), path.join(staging, "migrations", name), { recursive: true });
    }
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "deploy", "--schema", path.join(staging, "schema.prisma")], environment);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function rehearse() {
  await withDisposablePostgres(async ({ version, environment, sql, dumpPublic }) => {
    if (process.env.FYP_REQUIRE_POSTGRES_17 === "true") assert.match(version, /^17\./);
    const targetCount = migrations.length;
    assert.ok(targetCount > 9);
    const clean = environment();
    await verifyTestDatabaseEnvironment(clean);
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "deploy"], clean);
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "status"], clean);
    runFixtureCommand(process.execPath, [prismaCli, "validate"], clean);
    const cleanDiff = compareSchema(clean, 2);
    assert.match(cleanDiff, /Booking_boarding_stop_same_trip_fkey/);
    assert.match(cleanDiff, /TripLocationSample/);
    assert.match(cleanDiff, /Removed foreign key on columns \(tripId, fromTripStopId\)/);
    assert.doesNotMatch(cleanDiff, /assigned_driver_id|defaultDriverId/);
    runFixtureCommand(process.execPath, ["--import", "tsx", "prisma/seed.ts"], clean);
    assert.equal(sql('SELECT count(*) FROM "Route"'), "10");
    assert.equal(sql('SELECT count(*) FROM "Trip"'), "13");
    assert.equal(sql(protection), "4");
    assert.equal(sql(history), String(targetCount));
    assert.equal(sql(completedChecksums), expectedChecksums(targetCount));
    sql(reconciliation);
    verifySegmentRepair(sql);
    const fixtureState = `SELECT md5(jsonb_build_array(
      (SELECT jsonb_agg(t ORDER BY id) FROM "Trip" t),
      (SELECT jsonb_agg(b ORDER BY id) FROM "Booking" b),
      (SELECT jsonb_agg(u ORDER BY id) FROM "User" u))::text)`;
    const seeded = sql(fixtureState);
    sql(`ALTER TABLE "Bus" ADD CONSTRAINT fixture_reject_seed
      CHECK ("plateNumber" <> 'TAR-1002') NOT VALID`);
    const seedFailure = spawnSync(process.execPath, ["--import", "tsx", "prisma/seed.ts"],
      { env: clean, encoding: "utf8" });
    assert.equal(seedFailure.status, 1);
    assert.match(seedFailure.stderr, /No partial fixture transaction/);
    assert.equal(sql(fixtureState), seeded);
    sql('ALTER TABLE "Bus" DROP CONSTRAINT fixture_reject_seed');
    console.log("Forced fixture insert failure rolled back the seed transaction and preserved committed fixture rows.");
    console.log(`Clean installation: ${targetCount} migrations, documented schema representation differences, 10 Routes, 13 Trips, 4 identity and account history tables with RLS.`);

    const upgrade = environment(UPGRADE_DATABASE);
    await verifyTestDatabaseEnvironment(upgrade, UPGRADE_DATABASE);
    deployThrough(upgrade, 7);
    const query = (sqlText: string) => sql(sqlText, UPGRADE_DATABASE);
    assert.equal(query(history), "7");
    assert.equal(query(completedChecksums), expectedChecksums(7));
    query(readFileSync("tests/fixtures/seven-migration-upgrade.sql", "utf8"));
    const before = query(preserved);
    const constraints = query(legacyConstraints);
    const restore = environment(RESTORE_DATABASE);
    await verifyTestDatabaseEnvironment(restore, RESTORE_DATABASE);
    sql(dumpPublic(UPGRADE_DATABASE), RESTORE_DATABASE);
    assert.equal(sql(completedChecksums, RESTORE_DATABASE), expectedChecksums(7));
    assert.equal(sql(preserved, RESTORE_DATABASE), before);
    assert.equal(sql(legacyConstraints, RESTORE_DATABASE), constraints);
    deployThrough(restore, 9);
    assert.equal(sql(history, RESTORE_DATABASE), "9");
    assert.equal(sql(completedChecksums, RESTORE_DATABASE), expectedChecksums(9));
    deployThrough(restore, 14);
    assert.equal(sql(history, RESTORE_DATABASE), "14");
    assert.equal(sql(completedChecksums, RESTORE_DATABASE), expectedChecksums(14));
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "deploy"], restore);
    sql(reconciliation, RESTORE_DATABASE);
    assert.equal(sql(completedChecksums, RESTORE_DATABASE), expectedChecksums(targetCount));
    assert.equal(sql(preserved, RESTORE_DATABASE), before);
    console.log("Synthetic seven-migration dump restored, upgraded to the accepted nine- and fourteen-migration schemas and then to this candidate.");
    // Deliberately fail late in the first pending migration on this disposable target.
    query('CREATE TABLE "PasswordResetToken" (fixture_conflict integer)');
    const forcedFailure = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
      env: upgrade, encoding: "utf8",
    });
    assert.equal(forcedFailure.status, 1);
    assert.match(forcedFailure.stderr, /P3018/);
    assert.equal(query(preserved), before);
    assert.equal(query(history), "7");
    assert.equal(query(`SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'User' AND column_name = 'emailVerifiedAt'`), "0");
    query('DROP TABLE "PasswordResetToken"');
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "resolve", "--rolled-back", migrations[7]!], upgrade);
    console.log("Synthetic late DDL conflict rolled back without modifying baseline data. Recovered the local migration history.");
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "deploy"], upgrade);
    assert.equal(query(preserved), before);
    assert.equal(query(history), String(targetCount));
    assert.equal(query(protection), "4");
    assert.equal(query(`SELECT count(*) FROM "User" WHERE
      (role = 'STUDENT' AND "studentIdentityAssurance" = 'LEGACY_PROTOTYPE' AND "emailVerifiedAt" IS NULL)
      OR (role IN ('DRIVER','ADMIN') AND "emailVerifiedAt" = "createdAt")`), "3");
    const drift = compareSchema(upgrade, 2);
    assert.match(drift, /assigned_driver_id/);
    assert.match(drift, /defaultDriverId/);
    const withoutLegacy = drift.trim().split("\n\n")
      .filter((section) => !section.includes('Changed the `Bus` table'))
      .map((section) => section.split("\n").filter((line) => !line.includes("defaultDriverId")).join("\n"))
      .join("\n\n");
    assert.equal(withoutLegacy.trim(), cleanDiff.trim());
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "deploy"], upgrade);
    assert.equal(query(preserved), before);
    assert.equal(query(history), String(targetCount));
    runFixtureCommand(process.execPath, [prismaCli, "migrate", "status"], upgrade);

    assert.equal(query(completedChecksums), expectedChecksums(targetCount));
    query(reconciliation);
    query(reconciliation);
    assert.equal(query(legacyConstraints), constraints);
    assert.equal(query(preserved), before);
    assert.equal(compareSchema(upgrade, 2), drift);
    // Use the restored copy with exactly 17 records. The failure exercise
    // above intentionally leaves an additional rolled-back entry on upgrade.
    const restored = (statement: string) => sql(statement, RESTORE_DATABASE);
    const runtimePassword = randomBytes(32).toString("hex");
    restored(segmentRepair);
    restored("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;");
    restored(runtimeGrants);
    restored(`ALTER ROLE fyp_runtime_login PASSWORD '${runtimePassword}'`);
    const runtimeUrl = new URL(restore.DATABASE_URL!);
    runtimeUrl.username = "fyp_runtime_login";
    runtimeUrl.password = runtimePassword;
    runFixtureCommand(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/rehearse-migrations.ts", "--check-upgrade-runtime"], {
      ...restore, FYP_RUNTIME_DATABASE_URL: runtimeUrl.toString(),
    });
    assert.equal(restored(`CREATE ROLE fyp_fixture_api_role NOLOGIN;
      GRANT USAGE ON SCHEMA public TO fyp_fixture_api_role;
      GRANT SELECT ON "EmailVerificationToken", "PasswordResetToken", "ExternalAuthIdentity" TO fyp_fixture_api_role;
      SET ROLE fyp_fixture_api_role;
      SELECT (SELECT count(*) FROM "EmailVerificationToken") +
        (SELECT count(*) FROM "PasswordResetToken") +
        (SELECT count(*) FROM "ExternalAuthIdentity");`).split("\n").at(-1), "0");
    assert.equal(restored('SELECT count(*) FROM "Route" WHERE "defaultDriverId" IS NULL'), "1");
    assert.equal(restored('SELECT count(*) FROM "Route" WHERE "defaultDriverId" IS NOT NULL'), "10");
    assert.equal(restored('SELECT count(*) FROM "Bus" WHERE assigned_driver_id IS NOT NULL'), "1");
    console.log(`Upgrade: 7 → ${targetCount}, repeat deploy was a no-op, historical rows and both legacy values preserved; old Route constraint no longer blocks a new Trip-authority route.`);
  });
}

void (process.argv.includes("--check-upgrade-runtime") ? checkUpgradeRuntime() : rehearse()).catch((error: Error) => {
  // Assertions can contain fixture secrets or hashes, so report only their source location.
  const location = error.stack?.split("\n").find((line) => line.includes("rehearse-migrations.ts:"));
  console.error("Migration rehearsal failed", location?.trim() ?? error.name);
  process.exitCode = 1;
});
