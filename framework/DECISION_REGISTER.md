# Project decision register

The approved working target is defined in [APP_SPECIFICATION.md](APP_SPECIFICATION.md). References below identify topic groups in the owner's v0.2 reconciliation. The original responses and personal academic files stay in the owner's workspace.

| Source | Result incorporated in the working target |
| --- | --- |
| A, B, K | Generic academic prototype, feature review workflow, minimum architecture change and private disposable PostgreSQL verification. Shared rollout is a separate decision. |
| C, X05 | Trip owns assignments. Allow advance requests on pending-staffing services, require an assigned operational Driver and Bus at start, preserve historical snapshots and permit compatible audited preboarding replacement. |
| D, H, X01 | Three MYT calendar days, stop-specific actual boarding cutoff, planned departure floor and two-minute dwell. Thirty-minute origin suspension needs an explicit operational resolution. |
| D, E, F, X03–04 | Automatically allocate one seat across all journey segments, prevent duplicate rides and overlapping planned entitlements, preserve compatible FIFO and explicit wait/stand outcomes. |
| H, X02, X06, X10 | Current duty controls service; QR and card-confirmed manual check-in share rules. Preserve actual journey outcomes, actor and reason on interruption. |
| G | Use recorded actual deduction, rehabilitate by complete penalty-free 24-hour intervals, and apply one appeal within 14 days and one audited restoration. |
| I, X08, X12 | Institution-managed Google identity for Students, independent configured email/hosted-domain checks, controlled staff credentials and isolated demo. Preserve identities and history during migration and recovery. |
| J, X07, X09, X11 | Persist outcomes and notices, invalidate/refetch across roles, and use retry-safe jobs. Deterministic metrics and operator actions remain authoritative. |
| L | Maintain functional core workflows in Round 1. Broad presentation and additional demo surfaces belong in Round 2. |

## Resolved conflicts with historical policy

| Historical behavior or authority | Working decision and consequence |
| --- | --- |
| Proposal and baseline require manual seat choice and a rolling seven-day opening. | Automatic numbered allocation and three MYT calendar days. Preserve segment claims and document the academic change. |
| Historical planned scan lead and grace policies can conflict with early intermediate arrival. | Origin has a lead-time rule. Intermediate arrival for service starts boarding immediately. Normal departure obeys schedule and dwell. |
| Historical Walk-in retry creates another intent; an older specification contemplated spare-seat use. | Retry the same standing request where eligible and maintain distinct final demand. |
| Prior text allows driver emergency cancellation; accepted runtime limits cancellation to Admin. | Admin records service cancellation/interruption. Driver reports issues and may act physically when safety requires it. |
| Sheets and old requirements use campus-specific naming and default route assumptions. | Generic project positioning and configurable institution/demo context. |

## Unresolved implementation details and external facts

| Question | Alternatives and consequence | Recommendation |
| --- | --- | --- |
| How long may a revised origin confirmation remain effective? The target specifies a bounded revised service time and recheck but gives no separate confirmation duration. | A revised expected start with the same 30-minute tolerance provides one model. A separately entered expiry gives Admin more control and can produce inconsistent windows. | Apply the existing 30-minute tolerance to an explicitly recorded later expected start. Preserve the published schedule and record the confirming actor. |
| Pending staffing request suspension says “before planned service” without a numeric lead. | Suspend at origin duty eligibility or at planned departure. The latter leaves a period when start is already eligible but staffing remains unavailable. | Use the origin duty eligibility boundary for suspension. |
| Completion/late/no-show records require historical evidence under the revised policy. | Reclassifying older records without evidence risks inventing service events. Preserving existing state excludes some historical cohorts from new metrics. | Preserve old results. Classify newly evidenced outcomes and flag historical ambiguity in analytics. |
| Institutional Google hosted domain, official network data, approved sender/budget and real-device requirements. | Controlled verification can support institution-specific demonstrations. Synthetic fixtures permit full business verification independently. | Keep providers off by default and confirm each external fact with the owner before enabling it. |
| Supervisor rubric, deadline and approval of the changed individual scope. | Treat revised chapters as design evidence or publish approved final academic claims after confirmation. | Align implementation with the owner-authorized target. Confirm final academic wording with the supervisor. |

## Round 2 implementation decisions

- Record original intermediate and terminal arrivals and allow a reasoned Admin reversal only while the latest arrival is open and has no dependent passenger consequences. Use the single-use penalty restoration path for eligible operator error.
- Use an authenticated bounded polling fallback for the personal inbox and a separate anonymous read model for the stop display. Keep private Trip rooms unchanged.
- Count final capacity demand once per Student and Trip across request modes. A later boarding supersedes earlier unserved attempts. An explicit final full attempt takes priority over a compatible wait expiry for category attribution. Unknown legacy reasons remain visible as missing evidence.
