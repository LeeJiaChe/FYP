# Round 1 traceability

The verified baseline is `88f579d`. The table records gaps to the v0.2 contract before product changes. Outcome evidence is recorded in the [handoff](HANDOFF.md).

| Acceptance | Existing source, API and schema | Required change and verification |
| --- | --- | --- |
| AT-01, AT-02 | `boarding.prisma.server.ts` records `TripStop.actualArrival`, `actualDeparture` and `passedAt` through `/api/trips/[id]/progress`. Reservation cutoff uses arrival. Pickup departure has no floor or dwell guard. | Distinguish origin service activation, enforce planned floor plus dwell and origin suspension/confirmation. Test early, on-time, delayed, unresolved and cancellation states. |
| AT-03 | `driver-operation.ts` resolves assignments. `Trip` indexes support planned overlap checks. Start locks the individual Trip. | Verify active exclusivity across resources and use a shared duty policy. Race Bus and Driver activation on PostgreSQL. |
| AT-04 | `/api/bookings` expects `tripSeatId`. `ReservedSeatSegment` has unique seat/segment claim. Availability is anonymous. | Allow seat-free confirmation in API and UI, choose a numbered seat under lock, test integral journey, adjacent reuse and last-seat contention. |
| AT-05 | Bookings, promotion and admission are separate use cases. `WalkInJourney` and `Booking` store independent claims. | Serialize Student entitlement across Trips and compare planned stop intervals. Clean up unused competing requests, preserve historical rides, retain valid existing data. |
| AT-06 | `WaitlistEntry` stores queue time and promoted booking. Queue is ordered by time and ID, duplicate active policy is journey-specific. | One active wait per Student/Trip, expire by boarding stop with reason and notice, apply actual departure late-promotion exemption. |
| AT-07 | `/api/walk-ins` uses old time rules and old intent TTL. Admission locks standing segments. `REJECTED_FULL` is terminal. | Same MYT service date, delay handling, same intent retry, explicit terminal expiry and no credit penalty. |
| AT-08 | QR and manual routes converge on `boarding.prisma.server.ts`. `CheckInMethod` and alighting evidence exist. | Preserve shared authoritative validation and verify operator/current stop, actual window and explicit card confirmation. |
| AT-09 | Fleet cancellation and direct cancellation share `cancelTripInTransaction`. Trip edits reject changes whenever passenger history exists. | Separate interruption from unused requests, preserve completed evidence and allow audited compatible preboarding replacement. |
| AT-10 | `Penalty` stores actual deducted points and `PenaltyAppeal` is unique per penalty. Credit is persisted on `User`. | Add credit ledger, recovery cursor and correction; test 14-day boundary, catch-up and duplicate appeals. |
| AT-11 | Google, demo password and staff reset have verified boundaries. Legacy public register and verification route code remains. | Align supported public flows with school SSO policy and operator-controlled configuration. Preserve existing session and fixture guards. |
| AT-12 | Socket.io publishes signed Trip-room invalidations. Authoritative persistence stays in Prisma. | Verify all lifecycle invalidations and reconnect recovery, including cancellation, credit and notification updates. |
| AT-13–AT-15 | Track UI and deterministic Admin metrics exist, no public Virtual Stop Display. | Round 1 functional role walkthrough and durable lifecycle evidence. Round 2 adds stop display and expanded presentation. |
| AT-16 | Nine forward migrations and guarded disposable runners; prior seven-migration shared baseline. | Rehearse clean, seven-migration and accepted-schema upgrade, preserve role/legacy/history values, verify exact candidate CI. |

## Candidate evidence map

| Acceptance | Candidate evidence |
| --- | --- |
| AT-01–AT-03 | Domain boundary tests for MYT opening, early/on-time/late dwell, and Driver duty. PostgreSQL integration covers two-resource activation races and Admin confirmation before actual departure. |
| AT-04–AT-05 | PostgreSQL seat, adjacent reuse, active and historical claim protection and cross-Trip concurrent reservation. Cross-path contention is exercised by the original standing and cancellation suites. A dedicated three-way reservation/promotion/admission case remains review work. |
| AT-06–AT-08 | PostgreSQL compatible promotion, late promotion outcome, standing constraints and signed credential authorization, plus browser queue/cancellation/QR/manual behavior. Dedicated retry and stale-expiry browser scenarios remain review work. |
| AT-09–AT-10 | PostgreSQL compatible replacement, interrupted passenger journeys, recovery catch-up, concurrent appeal and audited correction. Formal operator fault scenarios beyond cancellation and credit correction remain review work. |
| AT-11–AT-12 | Fixture and unit auth, actual trip-room Socket.io browser behavior, post-departure credit updates and reconnect checks. Personal inbox-wide realtime behavior and external sign-in remain unverified. |
| AT-13–AT-15 | Separate browser role exploration and responsive suite. Public stop display and broader analytics presentation remain Round 2. |
| AT-16 | PostgreSQL 17 clean installation, restored seven-to-nine-to-candidate upgrade, recorded conflict recovery and repeat deployment. The external review report records the exact candidate SHA and matching CI. |
