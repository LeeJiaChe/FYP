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

Chromium evidence includes 320 and 390 px phone views, 820 × 1180 Driver portrait, 1180 × 820 landscape and desktop Admin. Interactive before and after captures remain local to the workspace. Fifty concurrent read requests from four browser contexts returned HTTP 200 on the loopback prototype. These probes used three authenticated contexts and one public context. [Browser audit](PRODUCT_EXPERIENCE.md)

The [CI workflow](../.github/workflows/ci.yml) records clean install, generation and validation, scoped lint, clean and generated TypeScript checks, unit, architecture, PostgreSQL, rehearsal, production build, both dependency audits and the complete Chromium suite. Match the branch head SHA to the [Verification run](https://github.com/LeeJiaChe/FYP/actions/workflows/ci.yml?query=branch%3Afeature%2Fproduct-experience-v2) at review time.
