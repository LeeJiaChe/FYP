# Campus Shuttle Management System

An academic shuttle-service prototype with Student, Driver and Admin portals and a public stop display. It integrates the Passenger Reservation and Boarding Management System and Fleet Operations and Live Tracking in one Next.js application and PostgreSQL database, with a standalone Socket.io service. Location is simulated for demonstration.

## Daily development on the configured WSL workstation

Use **`~/FYPBusSystem-develop`** for normal development. Start new work from the [latest `develop`](docs/DEVELOPMENT.md#start-new-work). The local `fyp-dev` launcher manages Next.js and Socket.IO together.

```sh
cd ~/FYPBusSystem-develop
fyp-dev start
fyp-dev status
```

Open [Sign in](http://localhost:3001/login) for institutional Student access through Google or expand **Driver and admin sign-in**. Both health checks should report HTTP 200. Run `fyp-dev stop` when finished.

**Changes persist in shared Supabase.** The [shared upgrade](docs/HANDOFF.md) is complete. The application uses a restricted runtime login. Leave scheduled jobs, fixture logins and unrelated providers disabled. Daily startup needs no migrations or seed.

## Disposable demo and tests

The launcher and private configuration are specific to the configured workstation. For a fresh clone, automated tests or a demonstration, use the [isolated workflow](docs/DEVELOPMENT.md#isolated-verification).

Use a separate credential-free checkout, the Node version in `.nvmrc`, and PostgreSQL 17 on `PATH`. See the [demo guide](docs/DEMO_GUIDE.md) for the three-role walkthrough and public display.

```sh
npm ci
npx --no-install prisma generate
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run demo:fixture
```

## Project documents

- [Product specification](framework/APP_SPECIFICATION.md) and [project decisions](framework/DECISION_REGISTER.md)
- [Technical architecture](framework/ARCHITECTURE.md) and [system diagrams](docs/SYSTEM_DESIGN.md) and [individual academic scope](framework/INDIVIDUAL_DOCUMENTATION_SCOPE.md)
- [Development](docs/DEVELOPMENT.md), [authentication](docs/AUTHENTICATION_SETUP.md) and [deployment and recovery](docs/DEPLOYMENT_AND_RECOVERY.md)
- [Handoff](docs/HANDOFF.md), [verification evidence](docs/TESTING_EVIDENCE.md) and [documentation inventory](docs/DOCUMENTATION_INVENTORY.md)
- [Accepted design and gallery guide](docs/PRODUCT_DESIGN.md), [product traceability](docs/ROUND_2_TRACEABILITY.md) and [earlier browser audit](docs/PRODUCT_EXPERIENCE.md)
