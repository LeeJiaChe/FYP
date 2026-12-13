# Development and verification

## Normal shared development

The normal workspace on the configured Ubuntu/WSL installation is **`~/FYPBusSystem-develop`**. The local `fyp-dev` launcher uses Node 24.22.3, the locked dependencies and a dedicated tmux session. A fresh clone does not include the launcher or the private environment. If the launcher is outside your shell's PATH, use `~/.local/bin/fyp-dev`.

| Command | Effect |
|---|---|
| `fyp-dev start` | Start Next.js and Socket.IO together. Open [Campus Shuttle](http://localhost:3001/login). |
| `fyp-dev status` | Check [Next.js on port 3001](http://127.0.0.1:3001/api/health) and [Socket.IO on port 4000](http://127.0.0.1:4000/health). Expect HTTP 200 from both after startup. |
| `fyp-dev stop` | Stop both services. Shared data persists. |

Use **`http://localhost:3001/login`** in the browser. Google Identity Services uses the registered browser origin. The launcher binds both services to IPv4 loopback and checks health using `127.0.0.1`. If either service is unavailable, check for a port conflict, then run `fyp-dev stop`, `fyp-dev start` and `fyp-dev status`. Do not start duplicate processes.

The launcher loads the verified Student settings from private workstation storage. Leave the existing Web Client ID, exact email suffix and independently verified Workspace domain in place. Students use the Google button. Staff expand **Driver and admin sign-in** and use their privately issued credentials. A normal launch has no demo selector.

The local application writes to **shared development data** through the restricted Prisma connection. Keep the migration-owner connection outside the application. Leave `RUN_SCHEDULED_JOBS=false`, demo switches off and optional providers disabled. Do not deploy migrations, replay reconciliation SQL, reset, seed or run test suites from this workspace as part of startup.

## Start new work

Begin each new task from the latest `develop`. Stop the services before switching branches. Check for local changes. Preserve unfinished work on its own branch before proceeding.

```sh
cd ~/FYPBusSystem-develop
git status --short --branch
```

With a clean working tree, update by fast-forward only. If the branches have diverged, stop and inspect the history. Replace the example branch name with one describing the task.

```sh
git switch develop
git pull --ff-only origin develop
git switch -c feature/your-task
```

The [handoff](HANDOFF.md) records the accepted design and the earlier database cutover separately. Base new branches on the current `develop` tip.

## Isolated verification

Run the commands below only in a **separate, credential-free checkout** of the revision being tested. Do not copy the shared environment or export shared connection strings. The integration, rehearsal and browser runners provision private PostgreSQL fixtures. Use the [fixture demo](DEMO_GUIDE.md) for synthetic users and destructive scenarios.

Use the Node version in `.nvmrc`, locked npm dependencies and PostgreSQL 17 binaries. Ensure there are no project dotenv files.

```sh
npm ci
npx --no-install prisma generate
DATABASE_URL=postgresql://unused@127.0.0.1:1/fyp_build npx --no-install prisma validate
npm run lint
npm run lint:recovery
npx --no-install tsc --noEmit --incremental false
npm run typecheck
npm run test:unit
npm run test:architecture
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run test:integration
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION FYP_REQUIRE_POSTGRES_17=true npm run test:rehearsal
npx --no-install playwright install chromium
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run test:e2e
npm run build
npm audit --json
npm audit --omit=dev --json
git diff --check
```

The [CI workflow](../.github/workflows/ci.yml) also shows the build-only environment, App Router lint coverage and production build. See the [integration guide](../tests/integration/README.md), [architecture guide](../tests/architecture/README.md) and [deployment and recovery guide](DEPLOYMENT_AND_RECOVERY.md) for details. Never use `db:check` for isolated validation if it would use a shared URL, since it also queries migration status.
