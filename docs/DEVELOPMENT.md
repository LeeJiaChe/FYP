# Development and verification

Use the Node version in `.nvmrc`, locked npm dependencies and PostgreSQL 17 binaries. Run isolated database and browser commands in a checkout without project dotenv files. The approved fixture runner provisions its own database and restricts the child environment.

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
