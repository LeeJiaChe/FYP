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
