# Current runtime, data and workflow design

[Architecture](../framework/ARCHITECTURE.md) defines the technical boundaries. The [Prisma schema](../prisma/schema.prisma) and committed migration SQL define the database details.

```mermaid
flowchart LR
  P[Student, Driver, Admin portals] --> N[Next.js routes and use cases]
  V[Anonymous stop display] -->|bounded projection| N
  P <-->|signed Trip invalidation| S[Socket.io]
  N -->|authoritative transactions and projections| D[(PostgreSQL)]
  N -->|minimal Trip invalidation| S
  S -->|one configured scheduler| N
  N -.-> O[Optional provider adapters]
```

```mermaid
erDiagram
  USER ||--o{ BOOKING : reserves
  USER ||--o{ WAITLIST_ENTRY : requests
  USER ||--o{ WALK_IN_INTENT : requests
  USER ||--o{ WALK_IN_JOURNEY : boards
  USER ||--o{ STUDENT_ACCOUNT_STATUS_HISTORY : subject
  USER ||--o{ CREDIT_ADJUSTMENT : receives
  USER ||--o{ NOTIFICATION : receives
  ROUTE ||--o{ TRIP : schedules
  BUS ||--o{ TRIP : assigned
  TRIP ||--|{ TRIP_STOP : snapshots
  TRIP ||--|{ TRIP_SEGMENT : partitions
  TRIP ||--|{ TRIP_SEAT : inventories
  TRIP ||--o{ TRIP_STATUS_HISTORY : records
  TRIP_STOP |o--o{ TRIP_STATUS_HISTORY : affected
  BOOKING ||--o{ RESERVED_SEAT_SEGMENT : claims
  TRIP_SEGMENT ||--o{ RESERVED_SEAT_SEGMENT : contains
  WALK_IN_JOURNEY ||--o{ STANDING_SEGMENT_CLAIM : claims
  TRIP_SEGMENT ||--o{ STANDING_SEGMENT_CLAIM : contains
  BOOKING ||--o| PENALTY : incurs
  PENALTY ||--o| PENALTY_APPEAL : receives
```

```mermaid
sequenceDiagram
  participant A as Authorized portal
  participant N as Next.js use case
  participant D as PostgreSQL
  participant S as Socket.io
  A->>N: Request reservation or operator action
  N->>D: Validate authority, lock resources, recheck invariants
  D-->>N: Commit outcome, claims, audit and notifications
  N-->>A: Authoritative result
  N->>S: Minimal Trip invalidation
  S-->>A: Changed Trip
  A->>N: Refetch authorized projection
  Note over A,N: Student inbox separately refreshes using the signed session
```

Arrival correction checks the open stop and the expected recorded instant under the Trip row lock. The original arrival record remains attributed. The correction adds a second event with before and after facts. If a ride, waitlist expiry, intent or attendance record depends on the arrival, the service keeps the history and uses the existing compensating workflows. The public stop board receives only anonymous read-model fields and has no subscription token.
