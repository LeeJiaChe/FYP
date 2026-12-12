# Round 2 architectural review handoff

The review branch `feature/product-experience-v2` starts from Round 1 candidate `32d9da7e03b1fcf9f3e25e181f47ab5ad9b57aa1`, accepted conditionally after [run 48882580265](https://github.com/LeeJiaChe/FYP/actions/runs/48882580265). Review the branch's [Verification runs](https://github.com/LeeJiaChe/FYP/actions/workflows/ci.yml?query=branch%3Afeature%2Fproduct-experience-v2) against its exact head SHA.

| Review area | Evidence |
| --- | --- |
| Round 1 closure | Controlled stop correction with original and compensating evidence, three-way entitlement contention, all-path physical-card confirmation and terminal Walk-in retry/expiry. [A1–A6 closure and AT-01–16](ROUND_2_TRACEABILITY.md) |
| Product experience | Student journey-focused home and booking, Driver current-stop workspace and Admin Students. The stop display projects anonymous departures. [Design and browser evidence](PRODUCT_EXPERIENCE.md) |
| Notifications | Signed Trip invalidation, authoritative refetch, private inbox polling and reconnect refresh. One scheduler entry invokes eligible reminders following passenger and credit reconciliation, with a durable deduplication key. |
| Analytics | Distinct boarded, completed and interrupted rides, terminal demand reasons, measured departures and inferred occupancy. [Definitions and historic limits](ANALYTICS_METRICS.md) |
| Database | Seventeen migrations, including the original fourteen. Three forward migrations add manual-card evidence, Student status audit and original stop arrival evidence. [System design](SYSTEM_DESIGN.md) · [Verification](TESTING_EVIDENCE.md) |
| Demo | Guarded, private fixtures include overdue service, reported delay, compatible spare Bus and synthetic credit recovery. [Startup, walkthrough and shutdown](DEMO_GUIDE.md) |
| Documentation | The product contract, technical architecture and handoff are current. Phase and prior acceptance records retain their evidence and revision history. [Inventory](DOCUMENTATION_INVENTORY.md) |

Passenger Reservation and Boarding Management and Fleet Operations and Live Tracking remain parts of one application and database. Confirm the revised individual scope, rubric and submission wording with the supervisor. The evidence covers a prototype for a campus service.

Shared Supabase remains read-only. Shared rollout requires a real backup, isolated restore, checksum and grant review and owner-authorized cutover. Verify institution-managed Workspace, actual email delivery, physical camera, external providers and hosting in separate controlled runs. Background push, SMS, school registry integration, physical GPS hardware, native apps and automatic fleet optimization remain outside scope.

Keep the previous review branches, develop, master, backups and private owner inputs. Future integration follows architectural review and separate authorization.
