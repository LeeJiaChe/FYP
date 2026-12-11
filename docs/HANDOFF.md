# Round 1 handoff

## Engineering baseline

The review branch starts at `88f579d513a6d240b8c70feccbc409bd6a1c569f`, independently accepted in GitHub Verification run `45785515780`. Remote `develop` was `05d0046f772fe7a5361d16f8e06bebe3932f5885`, an ancestor 22 commits behind. Remote `master` was `38091a75d461cd733750594358062c83c7d30dcd`, an ancestor 28 commits behind. The review starts from the accepted release branch. The initial tracked working tree was clean. The existing stash, backup branches and owner input files are preserved in the local workspace.

## Baseline capabilities and current gap

Before Round 1 code changes the baseline has verified engineering coverage for directional topology, trip and capacity snapshots, planned overlap checks, seat segment claims, oldest-compatible queue promotion, signed passes and manual fallback, standing claims, actual-progress no-show, appeals, configurable-provider adapters and Socket.io invalidation. See the [Round 1 traceability matrix](ROUND_1_TRACEABILITY.md) for the revised targets, remaining gaps and regression evidence.

## Future synchronization and shared rollout

After separate authorization, fetch and verify branch tips and exact-SHA CI again in a clean worktree. If `origin/develop` remains an ancestor of the accepted baseline, advance it using a fast-forward-only operation. If it diverges, inspect the two histories and prepare a reviewed integration branch. Then integrate the Round 1 review branch only after architectural review. Preserve `master`, stashes and backups. Check the optional provider configuration separately before any environment rollout.

Treat the shared database as read-only for Round 1. Rollout requires a verified actual backup and restore, matching migration checksums, least-privilege grants review and separately approved handling of legacy assignment fields. Refer to the [historical rehearsal and rollout plan](../framework/RECOVERY_DATABASE_REHEARSAL.md) for the identity migrations and legacy `Route.defaultDriverId` compatibility.

## Candidate behavior and review limits

- The server applies MYT three-calendar-day reservation opening, stop-specific boarding closure and origin confirmation. Driver start holds existing schedule resource locks and checks actual Bus/Driver exclusivity. Service confirmation and assignment changes use distinctly typed audit actions. Ordinary pickup departure uses the later of published departure and boarding start plus two minutes. The stop-level arrival estimate does not produce attendance events.
- Student confirmation automatically selects the first eligible numbered TripSeat when the request omits a seat ID. The compatibility field for old callers remains guarded on the server. Trip locks protect seat and standing claims. Student row locks serialize cross-Trip entitlements and standing admission. Adjacent segments can reuse an identical numbered seat.
- Boarding closes waits at the served stop with an outcome and durable notice. Walk-in has one open request under the Trip lock, retryable full attempts, actual departure closure and stale-service reconciliation. It reserves no capacity until admission. Manual card admission can create and admit a standing journey atomically. Service interruption preserves completed records and records interrupted passenger outcomes and notifications separately from normal cancellation.
- Credit uses current balance, a recovery cursor, unique ledger source keys and actual deducted points. Appeal and operator correction share a single-use restoration identity. Controlled Student account status invalidates sessions and gates institutional sign-in. The status workspace is deferred; a reasoned protected mutation is present. Real Student Google Workspace authentication takes independent configured hosted and email domains. Legacy password registration and verification are restricted to the verified disposable fixture environment.
- Admin can confirm unconfirmed service and reassign a compatible preboarding Bus or Driver with a reason. A Bus replacement detaches an incompatible same-Bus ServiceBlock association, resequences the old block and preserves Trip and passenger snapshots. Bus state changes require confirmation of the affected unstarted Trip IDs. A delayed predecessor continues to own its active resources.

## Verification and remaining work

See the [traceability matrix](ROUND_1_TRACEABILITY.md) and [verification evidence](TESTING_EVIDENCE.md). Unverified external steps include live institutional Workspace sign-in, real email delivery and physical cameras. Simulated GPS, signed demo-token scans and Chromium fixture behavior provide isolated evidence. Pending review details include a reversible stop-progress correction UI, earlier manual card confirmation on every legacy manual path, waitlist and Walk-in demand edge-case coverage, and end-to-end notification/credit delivery outside Trip-room subscriptions. Some historical queries retain the original timetable field names and cannot classify old records without evidence. The permitted policy decisions are documented in the [decision register](../framework/DECISION_REGISTER.md).

Round 2 is deferred, including the comprehensive portal redesign, Virtual Stop Display, full Student Management workspace, departure reminders, analytics presentation and final demonstration polish. The revised Chapters 1–4 align with the passenger prototype direction. The older academic proposal describes manual seat selection and seven-day reservation. Confirm the changed academic scope, interruption, recovery and role boundaries with the supervisor before formal submission. The academic modules remain in one integrated application and database.

## Five forward migrations

The candidate adds operational outcome evidence and enum values, credit adjustment history, typed operational audit actions reasoned local account availability, and a constraint extension for interrupted standing journeys. Historical SQL remains byte-for-byte in its original nine migrations. Existing rows retain legacy time and evidence, without data deletion or retrospective event fabrication. The runtime-grants proposal adds controlled access to the ledger table. The shared database was not used for candidate verification.

For separately approved shared rollout, verify target and checksum history and capture a real backup. Confirm restore viability and old-app compatibility for the fourteen-migration schema before an outage window. Rehearse with restricted runtime roles, record before/after counts and sample histories, reconcile the legacy nullable Route field only under authorization, then deploy the reviewed forward migrations. Pause on unexpected drift, grants or failed DDL. Validate the new runtime against the restored target and keep an agreed forward recovery or verified restore path. The synthetic restore rehearsal is development evidence.
