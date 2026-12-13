# Product acceptance handoff

## Accepted design on develop

The owner approved the illustrated Campus Shuttle experience after reviewing the refinement gallery. On 13 December 2026, `develop` fast-forwarded seven commits from `24c71246` to [`bb803ccdf2b8fef335a2f45e0d0483213969bd49`](https://github.com/LeeJiaChe/FYP/commit/bb803ccdf2b8fef335a2f45e0d0483213969bd49). This closes the transformation and refinement phase. Continue incremental work from the latest `develop`.

The [candidate verification](https://github.com/LeeJiaChe/FYP/actions/runs/49124248878) passed 429 tests across unit (280), architecture (21), PostgreSQL integration (99) and browser (29) suites. See the [develop verification for the application revision](https://github.com/LeeJiaChe/FYP/actions/runs/49130762421) and [accepted design record](PRODUCT_DESIGN.md). All 17 migrations and the Prisma schema were unchanged.

The normal launcher served the accepted design and Google's sign-in button. Both health endpoints returned HTTP 200. The restricted runtime read stops, routes, buses, trips and trip stops in a read-only transaction. No migration, seed, permission change or shared data update was needed.

## Shared development cutover · 13 December 2026

**Shared Supabase alignment is complete.** The engineering baseline was `f0385b1e3f55e1df0d868cafd48aaaeb6510286c`. [Develop verification](https://github.com/LeeJiaChe/FYP/actions/runs/49008358806) passed 427 automated tests using isolated fixtures. See the [checksum manifest](../prisma/operations/cutover.sha256) and [deployment and recovery guide](DEPLOYMENT_AND_RECOVERY.md).

| Area | Verified at cutover |
|---|---|
| Migration history | Prisma advanced from 7 to 17 completed migrations. Every checksum matched. No pending, failed or rolled-back entries remained. Repeat deployment made no changes. |
| Integrity | All 58 foreign keys were validated, including both same-Trip constraints on `TripSegment`. Both legacy assignment columns, values and foreign keys were preserved. `Route.defaultDriverId` now permits nulls. Original data matched before staff rotation. |
| Access | The restricted runtime login is separate from the migration owner. All 28 tables have row-level security (RLS), with 27 runtime policies. API roles have no table privileges on these objects. The Supabase Data API is disabled. |
| Application | Staff credential rotation invalidated prior sessions. Student records were unchanged. Staff sign-in, cross-role denials, fleet and Driver reads, a signed realtime subscription and both health endpoints passed on the shared connection. |

## Daily development

Use **`~/FYPBusSystem-develop`** on the configured WSL workstation. Start new work from the [latest `develop`](DEVELOPMENT.md#start-new-work). Run `fyp-dev start`, check `fyp-dev status`, and open [Sign in on port 3001](http://localhost:3001/login). Run `fyp-dev stop` when finished. The [development guide](DEVELOPMENT.md) covers the local launcher and isolated verification.

Use the configured institutional Google account for Student access or expand **Driver and admin sign-in** for staff. The owner verified institutional sign-in before integration. The restart check confirmed the same configuration and the Google-rendered button without signing in as the owner. Shared edits persist. Leave scheduled jobs, fixture logins and unrelated providers disabled. Real email delivery, physical camera acceptance and hosted deployment remain outside this check.

## Product review history

The interactive review started from `5ac22aa1931b555922c6562f508ec3363bb95352` ([accepted verification](https://github.com/LeeJiaChe/FYP/actions/runs/48968848117)). The reviewed application revision is `25d076ea732d7191ff8ac614c0901747c885c6e9`. The local owner report and gallery are in `test-results/product-acceptance/index.html`. See [testing evidence](TESTING_EVIDENCE.md) for the scope of this pass. Verify the documentation commit on the branch separately from the application revision.

## Previous Round 2 handoff

The owner review code revision is `98b38630c7750008a716f32f12ed41ddb2a5449c` on `feature/product-experience-v2`. Verify the published branch head against its exact [Verification run](https://github.com/LeeJiaChe/FYP/actions/workflows/ci.yml?query=branch%3Afeature%2Fproduct-experience-v2). Its Round 2 baseline was `96b16dc1253f99ade96e53913fcaba40dd843414`, which passed 280 unit, 21 architecture, 97 PostgreSQL integration and 26 Playwright tests. [Baseline verification](https://github.com/LeeJiaChe/FYP/actions/runs/48937632752)

The owner review fixed a Chromium layout viewport expansion at 320 px by letting the root minimum width respect the available space beside the scrollbar. A pre-hydration browser test covers the sign-in state, and the Student document-width assertions remain in place. A separate browser test now uses an eligible active duty for the Walk-in pass scenario across MYT midnight. The browser read probe completed 50 reads in four contexts, and the independent Student probe completed 150 reads across three waves with 50 fixture sessions. [Measurements and limitations](TESTING_EVIDENCE.md)

| Review area | Evidence |
| --- | --- |
| Round 1 closure | Controlled stop correction with original and compensating evidence, three-way entitlement contention, all-path physical-card confirmation and terminal Walk-in retry/expiry. [A1–A6 closure and AT-01–16](ROUND_2_TRACEABILITY.md) |
| Product experience | Student journey-focused home and booking, Driver current-stop workspace and Admin Students. The stop display projects anonymous departures. [Design and browser evidence](PRODUCT_EXPERIENCE.md) |
| Notifications | Signed Trip invalidation, authoritative refetch, private inbox polling and reconnect refresh. One scheduler entry invokes eligible reminders following passenger and credit reconciliation, with a durable deduplication key. |
| Analytics | Distinct boarded, completed and interrupted rides, terminal demand reasons, measured departures and inferred occupancy. [Definitions and historic limits](ANALYTICS_METRICS.md) |
| Database | Seventeen migrations, including the original fourteen. Three forward migrations add manual-card evidence, Student status audit and original stop arrival evidence. [System design](SYSTEM_DESIGN.md) · [Verification](TESTING_EVIDENCE.md) |
| Demo | Guarded, private fixtures include overdue service, reported delay, compatible spare Bus and synthetic credit recovery. [Startup, walkthrough and shutdown](DEMO_GUIDE.md) |
| Documentation | The product contract, technical architecture and handoff are current. Phase and prior acceptance records retain their evidence and revision history. [Inventory](DOCUMENTATION_INVENTORY.md) |

## Historical interactive review · disposable fixtures only

Start the guarded fixture command from a separate credential-free checkout and use the loopback URL it prints. From `/login`, choose **Student 1**, **Driver 1** or **Admin Staff** under **Demo Quick Login Accounts**, then select **Sign in**. Use a separate browser profile or context for each role. Open `/stop-display` in an anonymous fourth context.

1. **Student.** Sign in as fixture Student 6, then reserve the imminent campus-to-Wangsa Maju Section 2 trip for the current MYT day. Confirm the numbered seat in **Journeys** before Driver starts boarding. To repeat the PV corridor promotion, use Student 5 to observe the seeded wait and Student 4 to cancel the full-journey reservation. Use Student 2 for **Account → Credit history** and the synthetic deduction and recovery.
2. **Driver.** Use Driver 1 to start boarding, then **Manifest → E2E Boarding Student → Manual board**. Confirm the fixture card check and verify **On board**. Use Driver 2 and **More operations → Report expected delay** for the active inbound trip.
3. **Admin.** Open **Live Operations** for current progress and simulated telemetry. Open **Students**, search for the fixture Student 2 record (Alice Wong), and expand **Credit history**.
4. **Virtual Stop Display.** Select **Hospital ATM Tuanku Mizan** to see the delayed inbound service, a simulated estimate and anonymous seated and standing capacity. Refresh after the Driver delay report.

The reservation and boarding steps are time-sensitive. If the imminent Wangsa duty has become unconfirmed, restart the fixture to restore the original timing and scenario. Press **Ctrl+C** in the demo terminal for orderly shutdown, then rerun `TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run demo:fixture` to create a fresh cluster and obtain a new URL. Use [the walkthrough](DEMO_GUIDE.md) and [fixture accounts](../framework/DEMO_ACCOUNTS.md) for the full sequence.

Passenger Reservation and Boarding Management and Fleet Operations and Live Tracking remain parts of one application and database. Confirm the revised individual scope, rubric and submission wording with the supervisor. The evidence covers a prototype for a campus service.

Background push, SMS, school registry integration, physical GPS hardware, native apps and automatic fleet optimization remain outside scope.

Keep the previous review branches, develop, master, backups and private owner inputs. Future integration follows architectural review and separate authorization.
