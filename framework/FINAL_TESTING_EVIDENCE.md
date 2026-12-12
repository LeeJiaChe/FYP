# Final Testing Evidence

> Historical record · last substantive revision `953257b` on 2026-11-26. See the [current product contract](APP_SPECIFICATION.md) and [current handoff](../docs/HANDOFF.md).

## Verification layers

| Layer | What it proves |
|---|---|
| Unit/specification | Pure policies: journeys, timing/progress, lifecycle, credit, analytics formulas, telemetry and realtime contracts |
| Architecture | Prisma/server-only boundaries, thin transport rules, feature import direction and client/server separation |
| PostgreSQL integration | Real constraints, migrations, locks, atomic multi-row transitions, concurrent races and historical snapshots |
| Browser E2E | Complete visible mutations across Student, Driver and Admin portals with deterministic seeded preconditions |
| Production build | Next.js route/type compilation and deployable bundle generation |
| GitHub Actions | Executes the candidate on pinned Node 24, PostgreSQL 17 and Chromium from a clean checkout |

## Invariant-to-evidence map

| Invariant | Primary evidence |
|---|---|
| Adjacent seat reuse and overlapping conflict | Phase 4 PostgreSQL suite |
| One same seat across a multi-segment journey | Booking unit/specification and Phase 4 integration |
| Oldest-compatible-first waitlist fairness | Booking unit and Phase 4 integration |
| WalkInIntent consumes zero capacity | Phase 5 integration |
| Concurrent final standing place cannot over-admit | Phase 5 real PostgreSQL concurrency |
| Boarding/alighting preserve planned claims | Phase 5 integration |
| No-show uses actual progress and is retry-safe | Phase 6 integration |
| Appeal restores recorded credit once | Phase 6 concurrency integration |
| Bus/Driver overlap and cancellation effects | Phase 7 integration |
| GPS is persisted/source-tagged and retention-bounded | Phase 8 integration |
| Realtime Trip scope and event whitelist | Realtime unit/contract tests |
| Real Student/Driver/Admin mutations | Playwright core-flow suite |
| 320 px overflow and keyboard modal close | Playwright mobile suite |

## Interpretation

The suite demonstrates the listed behaviors; it does not mean “100% tested,”
prove absence of every defect, replace actual camera/manual checks, or constitute
large-scale performance/security testing. Final counts and clean-migration
evidence are recorded in `PHASE_10_RELEASE_READINESS.md`. The Phase 10 release
candidate baseline passed 73 unit/specification tests, 10 architecture tests,
61 real PostgreSQL 16 integration tests, and 8 Chromium browser E2E tests after
all six migrations were applied to clean isolated databases. The final
acceptance suite expands this to **77 unit/specification**, **11 architecture**,
**61 integration**, and **10 browser E2E** assertions; its exact pushed SHA and
Actions run are recorded in `FINAL_ACCEPTANCE_FIXES.md` and the final handoff.

## Institutional authentication phase

The focused authentication suite adds unit coverage for authoritative Google
claim validation, external-identity resolution outcomes, onboarding expiry and
purpose separation, role-specific password login, shared application-session
cookie policy, transactional email adapters, hashed/one-time staff password
reset behavior, and central environment policy. Architecture checks cover
server-only Google/Resend dependencies, raw-token persistence exclusions, thin
auth transports, gated Quick Login UI, and preserved seed fixtures. PostgreSQL
integration execution remains conditional on the guarded isolated
`TEST_DATABASE_URL`; no shared Supabase database may be used for this phase.

## November 2026 recovery

The counts above describe earlier baselines. The current review branch
verification uses pinned Node 24 and Playwright 1.55.1, and provisioner-owned
PostgreSQL fixture clusters. See the [fixture commands](../tests/integration/README.md),
[database rehearsal](RECOVERY_DATABASE_REHEARSAL.md), and [lock evidence](FINAL_CONCURRENCY_EVIDENCE.md).
The historical master job reached Chromium download and was cancelled near its
20-minute job limit. A download stall was observed, but its underlying cause
was unverified. The revised workflow uses bounded retries and a separate
Chromium installation timeout.

The accepted Round 1 baseline passed 271 unit/specification, 20 architecture, 78 integration and 12 browser tests at [f9e2c69](https://github.com/LeeJiaChe/FYP/actions/runs/45652187685). Round 2 commands, results and limitations are in the [Round 2 handoff](ROUND_2_FINAL_ACCEPTANCE.md).
