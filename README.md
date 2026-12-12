# Campus Shuttle Management System

An academic shuttle-service prototype with Student, Driver and Admin portals and a public stop display. It integrates the Passenger Reservation and Boarding Management System and Fleet Operations and Live Tracking in one Next.js application and PostgreSQL database, with a standalone Socket.io service. Location is simulated for demonstration.

## Start a local fixture demo

Use a credential-free checkout, the Node version in `.nvmrc`, and PostgreSQL 17 on `PATH`. See the [demo guide](docs/DEMO_GUIDE.md) for the three-role walkthrough and public display.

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
- [Product traceability](docs/ROUND_2_TRACEABILITY.md) and [design and browser audit](docs/PRODUCT_EXPERIENCE.md)
