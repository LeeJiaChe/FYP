# Final Runtime Architecture

> Historical record · last substantive revision `953257b` on 2026-11-26. See the [current product contract](APP_SPECIFICATION.md) and [current handoff](../docs/HANDOFF.md).

```mermaid
flowchart LR
  subgraph Browser[Responsive browser]
    Student[Student portal]
    Driver[Driver portal]
    Admin[Admin portal]
  end

  subgraph Next[Next.js 16 App Router]
    HTTP[Pages and thin Route Handlers]
    Features[Feature application/domain layer]
    Ingest[Authenticated location ingestion]
  end

  DB[(PostgreSQL 17\nDurable source of truth)]
  Edge[HTTPS ingress]
  GIS[Google GIS optional provider]
  Mail[Resend optional provider]
  RT[Standalone Socket.io process\nAuthenticated rooms + scheduled triggers]
  Sim[GPS simulator\nSIMULATED source]

  Browser -->|HTTPS fetch/mutation| Edge
  Edge --> HTTP
  Browser -->|Student sign-in| GIS
  Features -->|Staff reset message| Mail
  HTTP --> Features
  Features -->|Prisma transactions/queries| DB
  Features -->|post-commit bounded invalidation| RT
  RT -->|trip/location/occupancy changed| Browser
  Browser -->|event causes HTTP refetch| HTTP
  Sim -->|trusted request| Ingest
  Ingest --> Features
  Ingest -->|persist sample| DB
  Ingest -->|location.changed after commit| RT
  RT -->|trusted reconciliation/retention/simulator trigger| HTTP
```

The browser never accesses PostgreSQL directly. Socket.io transports minimal,
non-authoritative invalidations; missing events are recovered by HTTP refetch.
The simulator uses the same source-neutral ingestion use case intended for a
future physical GPS adapter.

The standalone process loads root `.env` files through Next.js `@next/env`
before validating secrets, so normal Windows/WSL development startup is simply
`npm run realtime`. In the Driver browser, camera frames are decoded through
native QR detection when available or the maintained `qr-scanner` worker
fallback; either path submits the short-lived signed token to the same Next.js
boarding endpoint for authoritative verification.

```mermaid
flowchart LR
  Lee[Passenger Reservation & Boarding\nindividual documentation focus]
  Shared[Shared Trip / TripStop / TripSegment /\nTripSeat / capacity / progress contracts]
  Wong[Fleet Operations & Live Tracking\nindividual documentation focus]
  Lee <--> Shared <--> Wong
```

This second diagram is an academic explanation of integration inside one
application. It does not create separate runtimes, databases, repositories, or
exclusive implementation-ownership claims.

The release deployment procedure includes production origin verification, separate runtime and migration roles, service readiness, short-lived socket renewal and one scheduler owner. See [deployment and recovery](../docs/DEPLOYMENT_AND_RECOVERY.md).
