# Verification evidence

The accepted engineering baseline was `88f579d513a6d240b8c70feccbc409bd6a1c569f`. GitHub [Verification run 45785515780](https://github.com/LeeJiaChe/FYP/actions/runs/45785515780) completed successfully for that exact SHA. The prior 402 automated passes apply to the original behavior.

- [Historical suite outcomes](../framework/FINAL_TESTING_EVIDENCE.md), [final recovery acceptance](../framework/ROUND_2_FINAL_ACCEPTANCE.md) and [acceptance fixes](../framework/FINAL_ACCEPTANCE_FIXES.md).
- [Historical concurrency](../framework/FINAL_CONCURRENCY_EVIDENCE.md), [security](../framework/FINAL_SECURITY_EVIDENCE.md) and [dependency evidence](../framework/FINAL_DEPENDENCY_AUDIT.md).
- [Historical seven-to-nine migration rehearsal](../framework/RECOVERY_DATABASE_REHEARSAL.md).

See [development](DEVELOPMENT.md) for commands and [handoff](HANDOFF.md) for candidate-specific results. Historical verification does not establish conformance with the revised product policies.

## Round 1 verification scope

Local verification used Node 24.22.3, pinned Chromium and PostgreSQL 17.12 in credential-free workspaces and private socket-only disposable clusters. The seven-migration fixture restores separately, upgrades through the accepted nine-migration schema, applies the candidate migrations and retains legacy Bus and Route assignment values. A separate upgrade documents injected DDL conflict recovery and a repeat deployment. The first candidate rehearsal additionally verified the constrained runtime role and protected identity tables. All old migration SQL is preserved.

Interactive pinned Chromium exploration used a 390×844 Student window, 820×1180 Driver window and 1440×950 Admin window. Student searched and confirmed an automatically assigned numbered seat. Driver started boarding on the resolved duty and observed the early-departure guard. Admin viewed the operational dashboard and confirmed the Driver-started service in the live Trip data. Playwright MCP could not start its configured Chrome distribution. The repository Chromium runner worked locally. Physical camera, institutional credentials and external providers were outside this evidence.

### Revised regression expectations

- The reservation window uses MYT calendar midnight three days before the boarding-stop date. Earlier tests assumed a rolling seven-day delay.
- Intermediate boarding begins at the actual service arrival. Normal pickup departure waits for both the timetable and two-minute dwell. End-only completion retains its own behavior.
- Preboarding physical presence alone does not end cancellation rights. A stale origin suspends new requests and retains prior entitlements until resolution.
- The test fixture positions the already-active tracking Bus independently from the imminent Driver boarding assignment. Resource conflicts are tested intentionally in PostgreSQL.
- Browser tests keep checking the complete journey, seat number, capacity, focus and actual departure invalidation. They confirm the reservation without a selectable seat grid.

## Round 2 evidence

The candidate adds an independent three-connection contention scenario, bounded stop correction and original arrival evidence, identity-card confirmation, same-request FULL retry and stale-service handling, account audit and reminder deduplication. The analytics test distinguishes observed terminal unserved demand, riders with interrupted journeys and unknown historical evidence. See [requirements traceability](ROUND_2_TRACEABILITY.md) for test names and boundaries.

The PostgreSQL 17.12 rehearsal installs 17 migrations from scratch. It upgrades a representative seven-migration schema and the restored nine- and fourteen-migration checkpoints, preserves checksums, historic passenger evidence and both legacy assignment values, then verifies repeat deployment. The controlled failed-DDL scenario rolls back and recovers on a private fixture. A distinct restricted runtime login exercises authentication, locks, Route and Trip creation, reservation, reminders, card-verified and signed boarding, manifest, interruption, Student status history and public projection. The first expanded probe exposed a missing TripSegment row-lock privilege. The checked-in grant proposal limits UPDATE to the required column, and the repeated isolated probe passes.

Chromium evidence includes 320 and 390 px phone views, 820 × 1180 Driver portrait, 1180 × 820 landscape and desktop Admin. Interactive before and after captures remain local to the workspace. [Browser audit](PRODUCT_EXPERIENCE.md)

The [CI workflow](../.github/workflows/ci.yml) records clean install, generation and validation, scoped lint, clean and generated TypeScript checks, unit, architecture, PostgreSQL, rehearsal, production build, both dependency audits and the complete Chromium suite. Match the branch head SHA to the [Verification run](https://github.com/LeeJiaChe/FYP/actions/workflows/ci.yml?query=branch%3Afeature%2Fproduct-experience-v2) at review time.

## Owner review and stabilization

[GitHub Verification 48937632752](https://github.com/LeeJiaChe/FYP/actions/runs/48937632752) passed on baseline `96b16dc1253f99ade96e53913fcaba40dd843414` with 280 unit, 21 architecture, 97 PostgreSQL integration and 26 Playwright tests, for 424 total. The rehearsal covered all seventeen migrations on PostgreSQL 17.

The complete local suite at `98b38630c7750008a716f32f12ed41ddb2a5449c` passed 425 tests (280 unit, 21 architecture, 97 PostgreSQL integration and 27 Playwright). All lint and type checks, the production build, both audits and the 17-migration disposable PostgreSQL 17.12 rehearsal passed. The following documentation commit carries the same application and tests.

### Mobile width investigation

The earlier Round 2 review recorded one 329 px `documentElement.scrollWidth` at a 320 px viewport in four attempts. The scan in that attempt found no element crossing the viewport. Three companion attempts, a later ten-run diagnostic and CI passed. The original sample has no element-level cause or timing trace. Round 2 report in local `test-results/round2-review/REPORT.md`

The owner review sampled pinned Chromium 140.0.7339.186 on WSL2 using the local fixture app and PostgreSQL 17.12. The matrix exercised Home, Book, Journeys, Track and Account at 320, 375, 390 and 430 px. It opened and closed the inbox over every tab in Dark with normal motion, Dark with reduced motion and Light with normal motion. Forty additional hard navigations at 320 px varied the initial tab and reopened the inbox after the client bookings fetch. Sampling covered animation frames, resize and font readiness, including 642 snapshots before React event props were attached to the mobile navigation. The diagnostic watched hydration errors and logged client data fetch and CSS transition or animation timing.

All 4,565 shell samples from the first sweep matched the document client and scroll widths, including 2,419 at 320 px. The inbox spanned 12–308 px at 320 px across the five tabs. The follow-up added 776 samples while exercising the trip review dialog, active tracking, the populated Account view and the inbox over tracking on Node 24.22.3. Document geometry matched throughout those interaction checkpoints. Frame measurements in local `test-results/final-owner-review/mobile.json` · Interaction measurements in local `test-results/final-owner-review/mobile-interactions.json`

The full local browser suite reproduced `scrollWidth` 329 with `clientWidth` 320 before the inbox opened. The reduced-motion login sequence reproduced it four times in twelve attempts. The login page already reported the wider layout viewport in a paired capture. On Student Home, Chromium DevTools reported a 329 × 739 layout viewport and a 320 × 720 visual viewport at scale 1. The root, body, shell and main border boxes remained 320 px wide. The diagnostic captured element and text rectangles, computed styles, pseudo-elements, viewport metrics, loaded fonts, attached React event props and transition timing. The abnormal reading persisted while the Student body was hidden during attribution, and a reload returned 320 × 720 in the paired trace. Reproduced width and geometry in local `test-results/final-owner-review/mobile-overflow-0.json` · Paired login and Student capture in local `test-results/final-owner-review/mobile-login-diagnostic-0.json`

The login response reproduced 329 px with JavaScript disabled and the body replaced by inert text. Removing the stylesheets restored 320 px. On that isolated response, the hard root `min-width: 320px` produced 329 px with the authored scrollbar and 336 px with Chromium's default scrollbar sizing. Letting the root minimum use the available width returned 320 px in three of three checks. The fix uses `min(320px, 100%)`, preserving the existing scrollbar behavior, and adds a strict 320 px pre-hydration sign-in regression. The existing Student assertion and inbox bounds remain in place. This evidence covers pinned Chromium and synthetic content. Physical-device behavior and other engines still require direct checks. Isolated response measurements in local `test-results/final-owner-review/mobile-login-ssr-isolation.json` · Root style controls in local `test-results/final-owner-review/mobile-root-css-isolation.json`

After the change, all 52 captures across the same tab, overlay and navigation matrix passed with no width mismatch or reported browser error. The 4,378 samples included 2,327 at 320 px, 688 at 375 px, 682 at 390 px and 681 at 430 px. Local files `test-results/final-owner-review/mobile-fixed.json` and `mobile-login-fixed-ssr.json` record the matrix and server-rendered checks.

### Walk-in browser regression

After 14:00 MYT, the fixture's Genting inbound service seeded ten hours ahead falls on the next service day. The earlier test reached its trip review but timed out at the disabled Walk-in Pass button, consistent with the service-day rule. The test now selects the first intermediate stop of the already-departed inbound Wangsa fixture, using that stop's planned MYT date and time to identify the departure. It still opens the journey review, generates the pass, checks the standing warning and verifies the fixture token control. The application eligibility policy is unchanged.

### Reconciled read smoke measurements

The Round 2 local artifacts record two distinct probes. Both targeted a loopback development app with disposable PostgreSQL and synthetic data. The review report records Node 24.22.3 and PostgreSQL 17.12 for the review environment. The browser timings came from pinned Chromium, and the Student smoke used fixture-only application-signed sessions. The measurement files do not stamp a separate commit SHA or request-by-request hardware and load metadata for either probe.

| Probe | Identities and sessions | Concurrent requests | Total reads and status | Wall-clock latency |
| --- | --- | ---: | --- | --- |
| Browser, four contexts | Three authenticated sessions (Student, Driver and Admin), plus one anonymous public context | 50 | 50, all HTTP 200 | p50 354 ms, p95 469 ms across the mixed reads |
| Student, `/api/auth/me` | 50 distinct synthetic Students, one signed session per Student, reused for all three waves | 50 | 50, all HTTP 200 | p50 541 ms, p95 658 ms |
| Student, `/api/bookings/mine` | Same 50 sessions | 50 | 50, all HTTP 200 | p50 312 ms, p95 445 ms |
| Student, `/api/notifications/mine` | Same 50 sessions | 50 | 50, all HTTP 200 | p50 306 ms, p95 460 ms |

The Student probe issued 150 reads in three successive waves of 50. Its latencies cover authenticated GET responses with a session already issued. They provide local smoke evidence for those read paths. Production capacity and concurrent booking throughput have no measurement in either probe. Booking contention has separate PostgreSQL correctness coverage. Browser measurements in local `test-results/round2-after/browser-evidence.json` · Student measurements in local `test-results/round2-review/authenticated-smoke.json`

### Interactive fixture evidence

Next.js and Socket.io health returned HTTP 200. One Socket.io service process had scheduling enabled, and its scheduled reconciliation returned HTTP 200. A signed WebSocket subscription received `location.changed`, and the next authoritative read returned a newer sample with source `SIMULATED`. The owner instance was seeded independently of the walkthrough mutations and left open in four separate Chromium contexts. The walkthrough exercised a numbered reservation, seeded waitlist promotion on cancellation, explicit card-confirmed manual boarding, Driver delay reporting, Student and Admin credit history and the anonymous stop display. Live runtime and windows in local `test-results/final-owner-review/live-fixture.json` · Walkthrough observations in local `test-results/final-owner-review/fixture-scenarios.json` · Screenshots in local `test-results/final-owner-review/README.md`

## Interactive product acceptance review

The review used repository Chromium 140.0.7339.186 in separate contexts with the guarded PostgreSQL 17.12 fixture. The configured Playwright MCP Chrome executable was absent. The accepted starting revision was `5ac22aa1931b555922c6562f508ec3363bb95352`. The application revisions through `25d076ea732d7191ff8ac614c0901747c885c6e9` reconcile boarding passes and drop-off estimates with admission, correct Driver progression labels, refresh timetable counts for both passenger modes, refresh incoming appeals and remove terminal journey tracking actions. The Admin confirmation now reflects interruption. Book and Track refresh the service list on entry. In a two-context race on a bus with one seat and no standing capacity, one rider received Seat 1. The other entered the queue, which expired at boarding.

The interactive checks included duplicate signed pass submission, manual card confirmation, automatic promotion and a second waiting passenger, service confirmation, arrival correction, cancellation, actual departure and no-show, credit history, account revocation and a standing passenger reconnecting after interruption. A filtered analytics view showed the same three admissions as the manifest, including one standing passenger. Regression assertions extend the existing Chromium workflows. Long-duration and contention evidence remains separate in the PostgreSQL suite.

See the local `test-results/product-acceptance/index.html` for the matrix, findings, screenshots and exact publication verification. The local evidence is excluded from Git. No external identity, physical scanning, real-world usability or shared rollout is certified.
