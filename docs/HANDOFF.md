# Round 1 handoff

## Engineering baseline

The review branch starts at `88f579d513a6d240b8c70feccbc409bd6a1c569f`, independently accepted in GitHub Verification run `45785515780`. Remote `develop` was `05d0046f772fe7a5361d16f8e06bebe3932f5885`, an ancestor 22 commits behind. Remote `master` was `38091a75d461cd733750594358062c83c7d30dcd`, an ancestor 28 commits behind. The review starts from the accepted release branch. The initial tracked working tree was clean. The existing stash, backup branches and owner input files are preserved in the local workspace.

## Baseline capabilities and current gap

Before Round 1 code changes the baseline has verified engineering coverage for directional topology, trip and capacity snapshots, planned overlap checks, seat segment claims, oldest-compatible queue promotion, signed passes and manual fallback, standing claims, actual-progress no-show, appeals, configurable-provider adapters and Socket.io invalidation. See the [Round 1 traceability matrix](ROUND_1_TRACEABILITY.md) for the revised targets, remaining gaps and regression evidence.

## Future synchronization and shared rollout

After separate authorization, fetch and verify branch tips and exact-SHA CI again in a clean worktree. If `origin/develop` remains an ancestor of the accepted baseline, advance it using a fast-forward-only operation. If it diverges, inspect the two histories and prepare a reviewed integration branch. Then integrate the Round 1 review branch only after architectural review. Preserve `master`, stashes and backups. Check the optional provider configuration separately before any environment rollout.

Treat the shared database as read-only for Round 1. Rollout requires a verified actual backup and restore, matching migration checksums, least-privilege grants review and separately approved handling of legacy assignment fields. Refer to the [historical rehearsal and rollout plan](../framework/RECOVERY_DATABASE_REHEARSAL.md) for the identity migrations and legacy `Route.defaultDriverId` compatibility.
