# Deployment and database recovery

The release candidate consists of one Next.js application, one durable PostgreSQL database and one persistent Socket.io service. The repository does not name an approved hosting account or public release origin. Run all examples below with the candidate from the review branch, and record the exact SHA, hostnames, runtime health, operator and date in the release record.

## Isolated rehearsal and interactive demo

Use a credential-free checkout, Node 24.22.3, Chromium for browser tests and PostgreSQL 17 client/server tools first on PATH. Verify `pg_config --bindir` identifies the 17 installation. Supply no project dotenv files to the disposable tooling.

```sh
npm ci
npx --no-install prisma generate
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION FYP_REQUIRE_POSTGRES_17=true npm run test:rehearsal
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run test:integration
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run test:e2e
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run demo:fixture
```

The last command is optional for the interactive demo. It prints a private loopback URL and starts one Socket.io process with one scheduler, using generated fixture secrets and synthetic data. Stop with Ctrl+C. Every run provisions and verifies a private Unix-socket cluster before seed or mutation. Automated browser tests use the real realtime process, with periodic jobs disabled for deterministic test data. Direct simulator requests also target that verified fixture.

## Deployment configuration

| Component | Required deployment configuration |
|---|---|
| Next.js | Build with the pinned Node version and reviewed lockfile. Set the browser-facing realtime URL at build time. Start with `npm run start` behind HTTPS. Use the exact HTTPS origin in `APP_BASE_URL`. Check `GET /api/health` for readiness. An unreachable database yields 503. |
| HTTPS ingress | Allow only the application hostname. Keep the application listener private. For per-IP throttling, replace the incoming `X-FYP-Client-IP` with the ingress's authenticated client address and set `TRUST_FYP_CLIENT_IP=true`. Configure ingress rate limits on authentication and bounded request sizes. This is required for horizontally scaled deployments because process counters reset on restart and are local to each instance. |
| Socket.io | Run `npm run realtime` in a persistent Node process supporting WebSocket upgrade and heartbeat timeouts. Set `REALTIME_HOST`, `REALTIME_PORT`, exact `CORS_ORIGIN`, private `NEXTJS_INTERNAL_URL`, and the shared realtime secret. Check `GET /health`. Keep `POST /emit` on a private route where feasible. Use a single process for this release because the in-memory adapter does not broadcast across replicas. |
| Scheduler | Start with `RUN_SCHEDULED_JOBS=false`. After controlled acceptance, designate exactly one realtime instance for no-show and credit reconciliation, passenger expiry, departure reminders, location retention and simulated GPS. Disable other instances and operators' schedulers. |
| Database | Store the application role DSN in the runtime secret store. Use a separate migration-owner DSN only in the operator environment. Use provider-supported TLS and verify endpoint/project identity, session pooling behavior and connection caps. |
| Secrets and logs | Generate distinct random JWT, QR and realtime secrets of at least 32 characters. Keep provider keys server-side except the purpose-specific browser Maps key and public Google Web Client ID. Keep authentication request bodies, credentials, pass tokens, reset fragments, connection strings and provider payloads out of ingress and application logs. |
| Optional providers | Start with Routes and Gemini flags off and no Maps browser key. Enable Google Student SSO or Resend only after the controlled checks in the authentication setup. Review separate Maps/Routes key restrictions, quotas and current terms before requesting authorization to enable paid integrations. |

No staff account with a public seed password can sign in outside a verified fixture. Arrange a secure staff credential rotation before deployment. Keep both demo flags off in hosted environments. Camera access on a physical phone requires the actual HTTPS deployment and device permissions.

## Shared database change gate

**Stop before shared writes.** Use the private approval report to pin the project reference, exact develop commit and successful push CI, a named operator and reviewer, window with abort deadline, maintenance contacts and restore destination. The [SHA-256 manifest](../prisma/operations/cutover.sha256) lists the seven existing migrations, ten pending migrations and three ordered SQL files. Require explicit owner approval of those ten, both repairs, role creation, grants, RLS, API role revocations, credential work and any separate Dashboard change. A successful Git integration grants no database authority.

### Read-only preflight and recovery custody

1. Use an exact clean release checkout with Node 24.22.3, locked dependencies and generated Prisma client. Check the file list against the manifest, verify its digest against the private report and run `sha256sum -c prisma/operations/cutover.sha256`. Keep all credentials, row data and recovery records outside the checkout. Never run test, seed or fixture tools with shared credentials.
2. Verify the Supabase project, region and health independently of the DSN. Use TLS with hostname verification and trusted CA, direct or session mode on 5432. Verify Prisma and libpq point at the same project, database, public schema and migration owner. Use explicit read-only transactions for inventory. Check the server version, current user, ownership, schema definitions, indexes, policies, memberships, default and effective ACLs, publications, triggers, exposed schemas, routines and views. Record role attributes, database and role settings, provider configuration, secret references and prior application build privately.
3. Compare the following ordered output to the first seven manifest entries. Require exactly seven completed records, no failed or rolled-back rows. Verify 23 public tables, the approved catalog differences and sorted original-column row fingerprints for all tables, including history, in UTC. Check both segment endpoints and order, passenger and seat relationships, staff role references and populated legacy assignments. Bus.assigned_driver_id stays nullable with DELETE SET NULL. Route.defaultDriverId starts required with DELETE RESTRICT. Both reference User(id) with UPDATE CASCADE. Stop on drift.

```sql
BEGIN READ ONLY;
SELECT current_database(), current_user, current_schema(), current_setting('server_version');
SELECT migration_name, checksum, finished_at IS NOT NULL AS finished,
       rolled_back_at IS NULL AS active
FROM public._prisma_migrations ORDER BY migration_name;
SELECT conname, convalidated, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid IN ('public."TripSegment"'::regclass, 'public."Bus"'::regclass,
                   'public."Route"'::regclass) AND contype = 'f' ORDER BY conname;
COMMIT;
```

4. Verify ciphertext SHA-256, independent encrypted copy, independent key recovery, retention and access controls. Authenticate and decrypt in memory into a separate controlled PG17 restore with compatible placeholder roles. Review the archive list. For a pre-existing empty public schema omit only its CREATE entry. Use pg_restore with --single-transaction and --exit-on-error, preserving owners and ACLs. Compare catalog and all data projections, rehearse the exact release and verify the result. For changed data stop, take a fresh encrypted public custom-format pg_dump with a fresh key, repeat custody and restoration, update the report and obtain renewed approval. A public dump excludes managed schemas, cluster roles, files, provider settings and WAL. Verify separate provider recovery options with the owner.
5. Confirm all external REST, GraphQL, service key and automation dependencies. The application uses server-side Prisma. If another consumer depends on these table privileges, stop and review a compatible plan. Record the Data API switch and exposed schemas privately. Arrange secure staff rotation and session revocation before activation.

### Ordered execution after written approval

1. Reconfirm identity and window. Stop all application instances, other writers, schedulers and concurrent DDL. Verify quiescence with operators and database activity. Keep RUN_SCHEDULED_JOBS=false. Recheck all preflight evidence under the freeze. Stop if the backup, hashes or scope no longer match.
2. Use an isolated operator shell, tracing off. Inject the owner DATABASE_URL and matching PGSERVICE privately. Check each command separately and stop on any unexpected outcome. Initial status must list exactly ten pending migrations and may return a nonzero status. Run deployment once. Require all seventeen names and digests, finished and active, and unchanged original projections before continuing.

```sh
npx --no-install prisma migrate status
npx --no-install prisma migrate deploy
```

3. Run each SQL file separately in the order below with a fresh session. Check the catalog after each commit. The operations are separate transactions. The first drops only Route.defaultDriverId NOT NULL after verifying the FK. The second locks both tables with a five-second lock timeout, verifies every endpoint and restores missing validated composite keys to TripStop(tripId, id) with both cascades. Require both keys exactly once. Retain both single-stop FKs, legacy values and all other rows. Repeat execution of either repair is safe on the reviewed schema.

```sh
psql -Xw -v ON_ERROR_STOP=1 -f prisma/operations/reconcile-legacy-route.sql
psql -Xw -v ON_ERROR_STOP=1 -f prisma/operations/reconcile-trip-segment.sql
```

4. Only after separate privilege approval run the following once. It creates a fresh NOLOGIN group fyp_app_runtime and a passwordless-at-creation LOGIN fyp_runtime_login with only that group. Existing roles abort the transaction. Set the login's generated SCRAM credential through a private owner-controlled channel after verifying privileges. Never pass a password in shell arguments or versioned SQL.

```sh
psql -Xw -v ON_ERROR_STOP=1 -f prisma/operations/provision-runtime-grants.sql
```

5. Verify all 28 tables use RLS, 27 application policies target only the server group and history has no runtime policy or grants. The server may see all application rows within granted verbs and columns. Continue to enforce end-user role and object checks in the application. Confirm no runtime ownership, role administration, elevated attributes, schema CREATE, history access or legacy field access. The TripSegment ID update grant permits row locks. Explicit revocations cover PUBLIC, anon, authenticated and service_role on these 28 tables only. Check effective table and column privileges including inheritance. Managed defaults remain unchanged. Review each future DDL for API grants, routine EXECUTE and views.
6. Only with separate approval and verified absence of consumers, disable the Data API in the target project's Data API settings and verify the switch. Otherwise preserve its setting and verify denied browser access and exposed schemas. Recheck all seventeen checksums, status, FK actions and validation, original fingerprints, backfills and passenger integrity. Repeat `npx --no-install prisma migrate deploy` as owner and require no pending migrations and identical history. Run `npx --no-install prisma migrate status` again.
7. Remove owner credentials from the app environment. Verify the actual runtime identity via its own connection, representative reads and denied history access. Complete approved staff credential rotation with session invalidation and secure delivery. Use separate runtime secrets and the configuration above. Start Next.js and realtime with jobs, fixture switches and optional providers off. Check both health endpoints, controlled role and object authorization, and representative reads before opening traffic. Record evidence and remaining limitations. Scheduler enablement requires independent approval.

### Stop and recovery

On any unexpected checksum, lock, migration, integrity, permission, connectivity or application result, halt immediately. Keep writers paused, jobs off and preserve redacted logs, catalog, history and last confirmed step. Close any failed transaction and inspect committed state separately. Earlier migrations and operations can remain committed. Never use reset, seed, db push, automatic migration resolution or improvised reverse DDL. Review a forward repair with the owner. Only return to a prior application after checking compatibility with nullable passwords, migrated identities and new data.

If recovery requires restore, obtain explicit authorization for the destination and potential data loss. Verify escrow and restore to a separate empty target as above. Reconstruct approved role memberships, credentials, defaults, API settings and provider configuration from the private record. Verify historical fingerprints, migration state, permissions and application compatibility before an owner-approved traffic switch. Keep the failed target isolated for investigation. Review any post-backup writes and invalidate obsolete credentials. Never restore Route NOT NULL over new null values.

- [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting)
- [Supabase Prisma connection guidance](https://supabase.com/docs/guides/database/prisma)
- [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)
