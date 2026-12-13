# Deployment and database recovery

## Current shared development state

The owner-approved shared Supabase upgrade completed on 13 December 2026. **Do not replay the initial cutover.** All 17 migrations, both schema repairs and the one-time runtime provisioning are complete. See the [verified handoff](HANDOFF.md) and [daily startup instructions](DEVELOPMENT.md#normal-shared-development).

Next.js connects through server-side Prisma using the restricted runtime login. The migration owner stays in the operator environment. The runtime cannot create schema objects in `public`, read migration history or access the legacy assignment fields. RLS covers 28 tables. The 27 application policies scope access to the server role. The application still checks each user's role and access to individual records. The Data API is disabled.

Keep `RUN_SCHEDULED_JOBS=false` and leave optional providers and demo authentication disabled. Shared development has no approved public deployment.

## Recovery after alignment

1. Pause writers and schedulers. Preserve the failed target and sanitized evidence. Inspect migration history, committed DDL, privileges and data integrity. Do not use reset, seed, `db push`, automatic migration resolution or improvised reverse DDL.
2. Identify the approved recovery point. The original encrypted backup covers the **pre-cutover public schema**. It excludes later writes, cluster identities, managed services, storage files and point-in-time recovery. Follow the approved retention and custody plan. Keep backups, key material and recovery records outside Git.
3. Verify the ciphertext checksum and authenticate the archive before restoration. Restore first to a separate isolated PostgreSQL 17 database with compatible roles. Review the archive list and retain owners and ACLs. If the empty public schema already exists, omit only its creation entry. Use `pg_restore --single-transaction --exit-on-error`. Compare the restored catalog, migration checksums, original row fingerprints and relationships with the private recovery record.
4. When rebuilding **from the original seven-migration snapshot in isolation**, use the [release manifest](../prisma/operations/cutover.sha256) and [historical runbook](https://github.com/LeeJiaChe/FYP/blob/f0385b1e3f55e1df0d868cafd48aaaeb6510286c/docs/DEPLOYMENT_AND_RECOVERY.md). Verify the 17 completed migrations, 58 validated foreign keys, legacy assignments, restricted access and application compatibility. Account for later writes separately. Replace restored credentials and invalidate old sessions before activation.
5. Obtain fresh owner approval before any shared repair, provider restore or traffic switch. Preserve the failed target for investigation.

## Isolated rehearsal and interactive demo

Follow [isolated verification](DEVELOPMENT.md#isolated-verification) in a separate checkout without shared credentials. The [interactive demo](DEMO_GUIDE.md) uses synthetic data and its own private scheduler. Its fixture URL and accounts apply only to that run.

## Deployment configuration

These settings describe a possible future hosted deployment. Use the local launcher for daily development.

| Component | Required deployment configuration |
|---|---|
| Next.js | Build with the pinned Node version and reviewed lockfile. Set the browser-facing realtime URL at build time. Start with `npm run start` behind HTTPS. Use the exact HTTPS origin in `APP_BASE_URL`. Check `GET /api/health` for readiness. An unreachable database yields 503. |
| HTTPS ingress | Allow only the application hostname. Keep the application listener private. For per-IP throttling, replace the incoming `X-FYP-Client-IP` with the ingress's authenticated client address and set `TRUST_FYP_CLIENT_IP=true`. Configure ingress rate limits on authentication and bounded request sizes. This is required for horizontally scaled deployments because process counters reset on restart and are local to each instance. |
| Socket.io | Run `npm run realtime` in a persistent Node process supporting WebSocket upgrade and heartbeat timeouts. Set `REALTIME_HOST`, `REALTIME_PORT`, exact `CORS_ORIGIN`, private `NEXTJS_INTERNAL_URL`, and the shared realtime secret. Check `GET /health`. Keep `POST /emit` on a private route where feasible. Use a single process for this release because the in-memory adapter does not broadcast across replicas. |
| Scheduler | Start with `RUN_SCHEDULED_JOBS=false`. Only after explicit approval, designate exactly one realtime instance for no-show and credit reconciliation, passenger expiry, departure reminders, location retention and simulated GPS. Disable other instances and operators' schedulers. |
| Database | Store the application role DSN in the runtime secret store. Use a separate migration-owner DSN only in the operator environment. Use provider-supported TLS and verify endpoint/project identity, session pooling behavior and connection caps. |
| Secrets and logs | Generate distinct random JWT, QR and realtime secrets of at least 32 characters. Keep provider keys server-side except the purpose-specific browser Maps key and public Google Web Client ID. Keep authentication request bodies, credentials, pass tokens, reset fragments, connection strings and provider payloads out of ingress and application logs. |
| Optional providers | Start with Routes and Gemini flags off and no Maps browser key. Enable Google Student SSO or Resend only after the controlled checks in the authentication setup. Review separate Maps/Routes key restrictions, quotas and current terms before requesting authorization to enable paid integrations. |

No staff account with a public seed password can sign in outside a verified fixture. The shared cutover included staff credential rotation. Review credentials separately before any future deployment. Keep both demo flags off in hosted environments. Camera access on a physical phone requires the actual HTTPS deployment and device permissions.

## Shared database change gate

The completed maintenance window grants no authority for future schema, permission or provider changes. For a new change, record the exact release commit, successful CI, target, current schema and history, proposed checksums, privilege changes, recovery point and maintenance window. Validate the upgrade and restore in isolation. Obtain explicit owner authorization for the reviewed scope.

Before execution, verify the TLS target and migration owner, pause writers and schedulers, and compare the frozen data and catalog with the approved baseline. Check inherited and default privileges, API roles, exposed views and routines, and runtime policies. Stop on unexpected drift, failed locks, exposure or data inconsistencies. Follow the recovery procedure above. Recheck history, data preservation, runtime access and both services before resuming traffic.

## References

- [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting)
- [Supabase Prisma connection guidance](https://supabase.com/docs/guides/database/prisma)
- [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)
