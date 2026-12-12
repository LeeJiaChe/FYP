import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";

import {
  boardManually,
  boardWithPass,
  confirmAlighting,
  getDriverManifest,
  issueAlightingPass,
  issueReservedBoardingPass,
  progressTrip,
} from "../../src/features/boarding/application/boarding";
import { issueSignedPass } from "../../src/features/boarding/infrastructure/pass-token.server";
import { cancelReservedBooking, createReservedBooking, joinJourneyWaitlist } from "../../src/features/bookings/application/reservations";
import { cancelTrip, scheduleTrip } from "../../src/features/trips/application/schedule-trip";
import {
  createWalkInIntent,
  issueWalkInPass,
} from "../../src/features/walk-ins/application/walk-ins";
import { ApplicationError } from "../../src/shared/application/application-error";
import { reconcilePassengerRequestsRecord } from "../../src/features/boarding/infrastructure/boarding.prisma.server";
import { reconcileDepartureReminders } from "../../src/features/notifications/infrastructure/departure-reminders.prisma.server";
import { listStudentAccounts, readStudentAccount, setStudentAccountStatus } from "../../src/features/identity/infrastructure/student-account.prisma.server";
import { productPolicy } from "../../src/shared/config/policies";
import { prisma } from "../../src/shared/db/prisma.server";

interface Scenario {
  tripId: string;
  departure: Date;
  driverId: string;
  stopIds: readonly string[];
  segmentIds: readonly string[];
  seatIds: readonly string[];
}

const created = {
  tripIds: [] as string[],
  routeIds: [] as string[],
  stopIds: [] as string[],
  busIds: [] as string[],
  userIds: [] as string[],
  lineIds: [] as string[],
};

const fixed = (instant: Date) => ({ now: () => new Date(instant) });
const studentActor = (userId: string) => ({ userId, role: "STUDENT" } as const);
const driverActor = (userId: string) => ({ userId, role: "DRIVER" } as const);

async function createUser(role: "ADMIN" | "STUDENT" | "DRIVER", label: string) {
  const suffix = randomUUID();
  const user = await prisma.user.create({
    data: {
      name: `Phase 5 ${label}`,
      email:
        role === "STUDENT"
          ? `${label.toLowerCase().replaceAll(" ", "-")}-${suffix}@student.tarc.edu.my`
          : `${label.toLowerCase().replaceAll(" ", "-")}-${suffix}@driver.test`,
      studentId: role === "STUDENT" ? suffix.slice(0, 8).toUpperCase() : null,
      passwordHash: "integration-only",
      role,
    },
  });
  created.userIds.push(user.id);
  return user.id;
}

async function createScenario(standingCapacity = 1, departure = new Date("2026-12-14T12:00:00+08:00")): Promise<Scenario> {
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const driverId = await createUser("DRIVER", `Driver ${suffix}`);
  const stops = await Promise.all(
    [0, 1, 2].map((position) =>
      prisma.stop.create({
        data: {
          code: `P5_${suffix}_${position}`,
          name: `Phase 5 ${suffix} Stop ${position}`,
          latitude: 3.2 + position / 100,
          longitude: 101.7 + position / 100,
        },
      }),
    ),
  );
  created.stopIds.push(...stops.map((stop) => stop.id));
  const line = await prisma.serviceLine.create({
    data: { code: `P5_${suffix}`, name: `Phase 5 Line ${suffix}` },
  });
  created.lineIds.push(line.id);
  const route = await prisma.route.create({
    data: {
      lineId: line.id,
      direction: "OUTBOUND",
      name: `Phase 5 Route ${suffix}`,
      routeStops: {
        create: stops.map((stop, position) => ({
          stopId: stop.id,
          position,
          travelDurationToNextMinutes: position === 2 ? null : 10,
        })),
      },
    },
  });
  created.routeIds.push(route.id);
  const bus = await prisma.bus.create({
    data: {
      plateNumber: `P5-${suffix}`,
      seatedCapacity: 2,
      standingCapacity,
      status: "ACTIVE",
    },
  });
  created.busIds.push(bus.id);
  const trip = await scheduleTrip(
    { userId: randomUUID(), role: "ADMIN" },
    {
      routeId: route.id,
      busId: bus.id,
      driverId,
      departureTime: departure.toISOString(),
    },
    fixed(new Date(departure.getTime() - 60 * 60 * 1_000)),
  );
  created.tripIds.push(trip.id);
  return {
    tripId: trip.id,
    departure,
    driverId,
    stopIds: trip.tripStops.map((stop) => stop.id),
    segmentIds: trip.tripSegments.map((segment) => segment.id),
    seatIds: trip.tripSeats.map((seat) => seat.id),
  };
}

async function reserve(studentId: string, scenario: Scenario, dropOffIndex = 2) {
  return createReservedBooking(
    studentActor(studentId),
    {
      tripId: scenario.tripId,
      tripSeatId: scenario.seatIds[0]!,
      boardingTripStopId: scenario.stopIds[0]!,
      dropOffTripStopId: scenario.stopIds[dropOffIndex]!,
    },
    fixed(new Date(scenario.departure.getTime() - 60 * 60 * 1_000)),
  );
}

async function createIntent(
  studentId: string,
  scenario: Scenario,
  boardingIndex = 0,
  dropOffIndex = 2,
  requestedAt = new Date(scenario.departure.getTime() - 60 * 60_000),
) {
  return createWalkInIntent(
    studentActor(studentId),
    {
      tripId: scenario.tripId,
      boardingTripStopId: scenario.stopIds[boardingIndex]!,
      dropOffTripStopId: scenario.stopIds[dropOffIndex]!,
    },
    fixed(requestedAt),
  );
}

async function startBoarding(scenario: Scenario) {
  const now = new Date(scenario.departure.getTime() - 5 * 60 * 1_000);
  await progressTrip(
    driverActor(scenario.driverId),
    scenario.tripId,
    { action: "START_BOARDING" },
    fixed(now),
  );
  return now;
}

async function boardIntent(studentId: string, scenario: Scenario, intentId: string, now: Date) {
  const pass = await issueWalkInPass(
    studentActor(studentId),
    intentId,
    fixed(now),
  );
  return boardWithPass(
    driverActor(scenario.driverId),
    scenario.tripId,
    pass.token,
    fixed(now),
  );
}

function requireWalkInBoarded(
  result: Awaited<ReturnType<typeof boardWithPass>>,
) {
  if (result.outcome !== "BOARDED" || !("walkInJourneyId" in result)) {
    throw new Error(`Expected walk-in boarding, received ${result.outcome}`);
  }
  return result;
}

after(async () => {
  await prisma.studentAccountStatusHistory.deleteMany({ where: { studentId: { in: created.userIds } } });
  await prisma.creditAdjustment.deleteMany({ where: { studentId: { in: created.userIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: created.userIds } } });
  await prisma.penaltyAppeal.deleteMany({ where: { studentId: { in: created.userIds } } });
  await prisma.penalty.deleteMany({ where: { studentId: { in: created.userIds } } });
  await prisma.standingSegmentClaim.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.walkInJourney.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.walkInIntent.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.tripStatusHistory.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.reservedSeatSegment.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.waitlistEntry.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.booking.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.tripSeat.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.tripSegment.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.tripStop.deleteMany({ where: { tripId: { in: created.tripIds } } });
  await prisma.trip.deleteMany({ where: { id: { in: created.tripIds } } });
  await prisma.routeStop.deleteMany({ where: { routeId: { in: created.routeIds } } });
  await prisma.route.deleteMany({ where: { id: { in: created.routeIds } } });
  await prisma.serviceLine.deleteMany({ where: { id: { in: created.lineIds } } });
  await prisma.stop.deleteMany({ where: { id: { in: created.stopIds } } });
  await prisma.bus.deleteMany({ where: { id: { in: created.busIds } } });
  await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
  await prisma.$disconnect();
});

describe("Phase 5 PostgreSQL walk-in capacity and pass issuance", () => {
  for (const [boardingIndex, departure] of [
    [0, "2026-12-15T00:05:00+08:00"],
    [1, "2026-12-14T23:55:00+08:00"],
  ] as const) {
    it(`opens scheduled walk-in issuance at MYT midnight for ${boardingIndex === 0 ? "origin" : "intermediate"} boarding`, async () => {
      const trip = await createScenario(1, new Date(departure));
      const student = await createUser("STUDENT", "Midnight request");
      const midnight = new Date("2026-12-15T00:00:00+08:00");
      await assert.rejects(
        createIntent(student, trip, boardingIndex, 2, new Date(midnight.getTime() - 1)),
        /Walk-in Pass issuance is not open for this boarding stop/,
      );
      assert.equal(await prisma.walkInIntent.count({ where: { tripId: trip.tripId } }), 0);
      const intent = await createIntent(student, trip, boardingIndex, 2, midnight);
      assert.equal(intent.boardingTripStopId, trip.stopIds[boardingIndex]);
    });
  }

  it("issues an intent/pass with zero standing claims", async () => {
    const scenario = await createScenario();
    const student = await createUser("STUDENT", "Intent Zero Claims");
    const intent = await createIntent(student, scenario);
    const pass = await issueWalkInPass(studentActor(student), intent.id, fixed(scenario.departure));
    assert.ok(pass.token);
    assert.equal(await prisma.walkInJourney.count({ where: { walkInIntentId: intent.id } }), 0);
    assert.equal(await prisma.standingSegmentClaim.count({ where: { tripId: scenario.tripId } }), 0);
  });

  it("admits a valid complete journey and duplicate scan is idempotent", async () => {
    const scenario = await createScenario(2);
    const student = await createUser("STUDENT", "Walkin Complete");
    const intent = await createIntent(student, scenario);
    const now = await startBoarding(scenario);
    const pass = await issueWalkInPass(studentActor(student), intent.id, fixed(now));
    const first = await boardWithPass(
      driverActor(scenario.driverId),
      scenario.tripId,
      pass.token,
      fixed(now),
    );
    const second = await boardWithPass(
      driverActor(scenario.driverId),
      scenario.tripId,
      pass.token,
      fixed(now),
    );
    assert.equal(first.outcome, "BOARDED");
    assert.equal(second.outcome, "ALREADY_BOARDED");
    assert.equal(await prisma.walkInJourney.count({ where: { walkInIntentId: intent.id } }), 1);
    assert.equal(await prisma.standingSegmentClaim.count({ where: { tripId: scenario.tripId } }), 2);
  });

  it("is segment-aware: full A-B does not make B-C full", async () => {
    const scenario = await createScenario(1);
    const [firstStudent, secondStudent] = await Promise.all([
      createUser("STUDENT", "Standing AB"),
      createUser("STUDENT", "Standing BC"),
    ]);
    const [first, second] = await Promise.all([
      createIntent(firstStudent, scenario, 0, 1),
      createIntent(secondStudent, scenario, 1, 2),
    ]);
    const originTime = await startBoarding(scenario);
    assert.equal((await boardIntent(firstStudent, scenario, first.id, originTime)).outcome, "BOARDED");
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
    const atB = new Date(scenario.departure.getTime() + 10 * 60 * 1_000);
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(atB));
    assert.equal((await boardIntent(secondStudent, scenario, second.id, atB)).outcome, "BOARDED");
    assert.equal(await prisma.standingSegmentClaim.count({ where: { tripId: scenario.tripId } }), 2);
  });

  it("rejects A-C when either requested segment is full without partial claims", async () => {
    const scenario = await createScenario(1);
    const [holder, requesting] = await Promise.all([
      createUser("STUDENT", "Full Segment Holder"),
      createUser("STUDENT", "Full Segment Request"),
    ]);
    const held = await createIntent(holder, scenario, 0, 1);
    const requested = await createIntent(requesting, scenario, 0, 2);
    const now = await startBoarding(scenario);
    await boardIntent(holder, scenario, held.id, now);
    const result = await boardIntent(requesting, scenario, requested.id, now);
    assert.equal(result.outcome, "FULL");
    assert.equal(await prisma.walkInJourney.count({ where: { walkInIntentId: requested.id } }), 0);
    assert.equal(
      await prisma.standingSegmentClaim.count({ where: { walkInJourney: { walkInIntentId: requested.id } } }),
      0,
    );
  });

  it("serializes concurrent scans for the final standing place", async () => {
    const scenario = await createScenario(1);
    const [firstStudent, secondStudent] = await Promise.all([
      createUser("STUDENT", "Concurrent Standing One"),
      createUser("STUDENT", "Concurrent Standing Two"),
    ]);
    const [first, second] = await Promise.all([
      createIntent(firstStudent, scenario),
      createIntent(secondStudent, scenario),
    ]);
    const now = await startBoarding(scenario);
    const results = await Promise.all([
      boardIntent(firstStudent, scenario, first.id, now),
      boardIntent(secondStudent, scenario, second.id, now),
    ]);
    assert.deepEqual(results.map((result) => result.outcome).sort(), ["BOARDED", "FULL"]);
    assert.equal(await prisma.walkInJourney.count({ where: { tripId: scenario.tripId } }), 1);
    for (const segmentId of scenario.segmentIds) {
      assert.equal(
        await prisma.standingSegmentClaim.count({ where: { tripId: scenario.tripId, tripSegmentId: segmentId } }),
        1,
      );
    }
  });
});

describe("Phase 5 boarding authorization and signed purpose", () => {
  it("isolates manifest, progress, manual boarding, and alighting by assigned Driver", async () => {
    const owned = await createScenario();
    const other = await createScenario();
    const unauthorized = driverActor(other.driverId);
    const isForbidden = (error: unknown) =>
      error instanceof ApplicationError && error.code === "FORBIDDEN";

    await assert.rejects(getDriverManifest(unauthorized, owned.tripId), isForbidden);
    await assert.rejects(
      progressTrip(
        unauthorized,
        owned.tripId,
        { action: "START_BOARDING" },
        fixed(owned.departure),
      ),
      isForbidden,
    );
    await assert.rejects(
      boardManually(
        unauthorized,
        owned.tripId,
        { kind: "RESERVED", identityCardConfirmed: true, bookingId: randomUUID() },
        fixed(owned.departure),
      ),
      isForbidden,
    );
    await assert.rejects(
      confirmAlighting(
        unauthorized,
        owned.tripId,
        { mode: "MANUAL", kind: "RESERVED", recordId: randomUUID() },
        fixed(owned.departure),
      ),
      isForbidden,
    );
  });

  it("rejects wrong-Trip scans and an unassigned driver", async () => {
    const [firstTrip, secondTrip] = await Promise.all([createScenario(), createScenario()]);
    const student = await createUser("STUDENT", "Wrong Trip Walkin");
    const intent = await createIntent(student, firstTrip);
    const now = await startBoarding(firstTrip);
    const pass = await issueWalkInPass(studentActor(student), intent.id, fixed(now));
    await assert.rejects(
      boardWithPass(driverActor(secondTrip.driverId), secondTrip.tripId, pass.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
    await assert.rejects(
      boardWithPass(driverActor(secondTrip.driverId), firstTrip.tripId, pass.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "FORBIDDEN",
    );
  });

  it("boards reserved QR only for the correct durable Trip and makes duplicate manual boarding idempotent", async () => {
    const scenario = await createScenario();
    const other = await createScenario();
    const student = await createUser("STUDENT", "Reserved QR");
    const booking = await reserve(student, scenario);
    const claimsBefore = await prisma.reservedSeatSegment.count({ where: { bookingId: booking.id } });
    const now = await startBoarding(scenario);
    const pass = await issueReservedBoardingPass(studentActor(student), booking.id, fixed(now));
    await assert.rejects(
      boardWithPass(driverActor(other.driverId), other.tripId, pass.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
    const scanned = await boardWithPass(driverActor(scenario.driverId), scenario.tripId, pass.token, fixed(now));
    const manual = await boardManually(
      driverActor(scenario.driverId),
      scenario.tripId,
      { kind: "RESERVED", identityCardConfirmed: true, bookingId: booking.id },
      fixed(now),
    );
    assert.equal(scanned.outcome, "BOARDED");
    assert.equal(manual.outcome, "ALREADY_BOARDED");
    assert.equal(await prisma.reservedSeatSegment.count({ where: { bookingId: booking.id } }), claimsBefore);
    const manifest = await getDriverManifest(
      driverActor(scenario.driverId),
      scenario.tripId,
    );
    assert.equal(manifest.manifest.length, 1);
    assert.deepEqual(Object.keys(manifest.manifest[0]!).sort(), [
      "alighted",
      "boarded",
      "boardingStop",
      "dropOffStop",
      "expectedToAlightHere",
      "expectedToBoardHere",
      "kind",
      "passengerName",
      "recordId",
      "seatNumber",
      "studentId",
    ]);
    assert.equal(manifest.manifest[0]!.expectedToBoardHere, true);
  });

  it("rejects expired, wrong-purpose, and token-record identity claims", async () => {
    const scenario = await createScenario();
    const [student, otherStudent] = await Promise.all([
      createUser("STUDENT", "Token Owner"),
      createUser("STUDENT", "Token Other"),
    ]);
    const booking = await reserve(student, scenario);
    const now = await startBoarding(scenario);
    const expired = await issueSignedPass(
      { purpose: "RESERVED_BOARDING", journeyKind: "RESERVED", recordId: booking.id, studentId: student, tripId: scenario.tripId },
      fixed(new Date(now.getTime() - 2 * 60 * 1_000)),
    );
    await assert.rejects(
      boardWithPass(driverActor(scenario.driverId), scenario.tripId, expired.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
    const wrongPurpose = await issueSignedPass(
      { purpose: "ALIGHTING", journeyKind: "RESERVED", recordId: booking.id, studentId: student, tripId: scenario.tripId },
      fixed(now),
    );
    await assert.rejects(
      boardWithPass(driverActor(scenario.driverId), scenario.tripId, wrongPurpose.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "VALIDATION",
    );
    const wrongStudent = await issueSignedPass(
      { purpose: "RESERVED_BOARDING", journeyKind: "RESERVED", recordId: booking.id, studentId: otherStudent, tripId: scenario.tripId },
      fixed(now),
    );
    await assert.rejects(
      boardWithPass(driverActor(scenario.driverId), scenario.tripId, wrongStudent.token, fixed(now)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
  });
});

describe("Phase 5 alighting and Trip progress", () => {
  it("records reserved Exit QR and manual walk-in alighting without changing planned claims", async () => {
    const scenario = await createScenario(2);
    const [reservedStudent, walkInStudent] = await Promise.all([
      createUser("STUDENT", "Exit Reserved"),
      createUser("STUDENT", "Exit Walkin"),
    ]);
    const booking = await reserve(reservedStudent, scenario, 1);
    const intent = await createIntent(walkInStudent, scenario, 0, 1);
    const now = await startBoarding(scenario);
    const reservedPass = await issueReservedBoardingPass(studentActor(reservedStudent), booking.id, fixed(now));
    await boardWithPass(driverActor(scenario.driverId), scenario.tripId, reservedPass.token, fixed(now));
    const admitted = requireWalkInBoarded(
      await boardIntent(walkInStudent, scenario, intent.id, now),
    );
    const reservedClaims = await prisma.reservedSeatSegment.count({ where: { bookingId: booking.id } });
    const standingClaims = await prisma.standingSegmentClaim.count({ where: { walkInJourneyId: admitted.walkInJourneyId } });

    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
    const atB = new Date(scenario.departure.getTime() + 10 * 60 * 1_000);
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(atB));
    const exitPass = await issueAlightingPass(
      studentActor(reservedStudent),
      { kind: "RESERVED", recordId: booking.id },
      fixed(atB),
    );
    await confirmAlighting(
      driverActor(scenario.driverId),
      scenario.tripId,
      { mode: "QR", token: exitPass.token },
      fixed(atB),
    );
    await confirmAlighting(
      driverActor(scenario.driverId),
      scenario.tripId,
      { mode: "MANUAL", kind: "WALK_IN", recordId: admitted.walkInJourneyId! },
      fixed(atB),
    );
    const [completedBooking, completedWalkIn] = await Promise.all([
      prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }),
      prisma.walkInJourney.findUniqueOrThrow({ where: { id: admitted.walkInJourneyId! } }),
    ]);
    assert.equal(completedBooking.alightingMethod, "QR");
    assert.equal(completedWalkIn.alightingMethod, "MANUAL");
    assert.equal(await prisma.reservedSeatSegment.count({ where: { bookingId: booking.id } }), reservedClaims);
    assert.equal(await prisma.standingSegmentClaim.count({ where: { walkInJourneyId: admitted.walkInJourneyId } }), standingClaims);
  });

  it("auto-completes boarded passengers when their planned drop-off leaves", async () => {
    const scenario = await createScenario(2);
    const [reservedStudent, walkInStudent] = await Promise.all([
      createUser("STUDENT", "Auto Reserved"),
      createUser("STUDENT", "Auto Walkin"),
    ]);
    const booking = await reserve(reservedStudent, scenario, 1);
    const intent = await createIntent(walkInStudent, scenario, 0, 1);
    const start = await startBoarding(scenario);
    await boardManually(driverActor(scenario.driverId), scenario.tripId, { kind: "RESERVED", identityCardConfirmed: true, bookingId: booking.id }, fixed(start));
    const admitted = requireWalkInBoarded(
      await boardIntent(walkInStudent, scenario, intent.id, start),
    );
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
    const atB = new Date(scenario.departure.getTime() + 10 * 60 * 1_000);
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(atB));
    const result = await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(new Date(atB.getTime() + 120_000)));
    assert.deepEqual(result.autoAlighted, { reserved: 1, walkIn: 1 });
    assert.equal((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).alightingMethod, "AUTO_PLANNED_STOP");
    assert.equal((await prisma.walkInJourney.findUniqueOrThrow({ where: { id: admitted.walkInJourneyId! } })).alightingMethod, "AUTO_PLANNED_STOP");
  });

  it("rejects boarding after the planned boarding stop has departed", async () => {
    const scenario = await createScenario();
    const student = await createUser("STUDENT", "Passed Boarding");
    const booking = await reserve(student, scenario);
    const start = await startBoarding(scenario);
    await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
    await assert.rejects(
      boardManually(driverActor(scenario.driverId), scenario.tripId, { kind: "RESERVED", identityCardConfirmed: true, bookingId: booking.id }, fixed(new Date(start.getTime() + 60_000))),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
  });

  it("rejects illegal transitions and cannot reverse ARRIVED or CANCELLED", async () => {
    const adminId = await createUser("ADMIN", `Admin ${randomUUID().slice(0, 8)}`);
    const arrived = await createScenario();
    await assert.rejects(
      progressTrip(driverActor(arrived.driverId), arrived.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(arrived.departure)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
    await startBoarding(arrived);
    await progressTrip(driverActor(arrived.driverId), arrived.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(arrived.departure));
    for (let position = 1; position <= 2; position += 1) {
      const time = new Date(arrived.departure.getTime() + position * 10 * 60 * 1_000);
      await progressTrip(driverActor(arrived.driverId), arrived.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(time));
      await progressTrip(driverActor(arrived.driverId), arrived.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(new Date(time.getTime() + 120_000)));
    }
    await assert.rejects(
      cancelTrip({ userId: adminId, role: "ADMIN" }, arrived.tripId, { reason: "Too late" }, fixed(new Date(arrived.departure.getTime() + 30 * 60 * 1_000))),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );

    const cancelled = await createScenario();
    await cancelTrip({ userId: adminId, role: "ADMIN" }, cancelled.tripId, { reason: "Vehicle unavailable" }, fixed(cancelled.departure));
    await assert.rejects(
      progressTrip(driverActor(cancelled.driverId), cancelled.tripId, { action: "START_BOARDING" }, fixed(cancelled.departure)),
      (error) => error instanceof ApplicationError && error.code === "CONFLICT",
    );
  });
});

it("interrupts boarded Reserved and Walk-in journeys without penalizing absent passengers", async () => {
  const scenario = await createScenario();
  const [reserved, standing, waiting, admin] = await Promise.all([
    createUser("STUDENT", "Interrupted Reserved"), createUser("STUDENT", "Interrupted Standing"),
    createUser("STUDENT", "Interrupted Pending"), createUser("ADMIN", "Interruption Operator"),
  ]);
  const booking = await reserve(reserved, scenario);
  const pending = await createIntent(waiting, scenario, 1, 2);
  const start = await startBoarding(scenario);
  await boardManually(driverActor(scenario.driverId), scenario.tripId, { kind: "RESERVED", identityCardConfirmed: true, bookingId: booking.id }, fixed(start));
  const card = await prisma.user.findUniqueOrThrow({ where: { id: standing } });
  const admitted = requireWalkInBoarded(await boardManually(driverActor(scenario.driverId), scenario.tripId, {
    kind: "WALK_IN_CARD", studentId: card.studentId!, dropOffTripStopId: scenario.stopIds[2]!, identityCardConfirmed: true,
  }, fixed(start)));
  await cancelTrip({ userId: admin, role: "ADMIN" }, scenario.tripId, { reason: "Vehicle cannot continue" }, fixed(start));
  const reservedAfter = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
  const standingAfter = await prisma.walkInJourney.findUniqueOrThrow({ where: { id: admitted.walkInJourneyId! } });
  assert.equal(reservedAfter.status, "INTERRUPTED");
  assert.equal(standingAfter.status, "INTERRUPTED");
  assert.equal(reservedAfter.actualAlightedAt, null);
  assert.equal(standingAfter.actualAlightedAt, null);
  assert.equal((await prisma.walkInIntent.findUniqueOrThrow({ where: { id: pending.id } })).outcomeReason, "SERVICE_INTERRUPTED");
  assert.equal(await prisma.penalty.count({ where: { booking: { tripId: scenario.tripId } } }), 0);
  assert.equal(await prisma.notification.count({ where: { deduplicationKey: { startsWith: `trip-cancelled:${scenario.tripId}:` } } }), 3);
});

it("serializes direct reservation, release-driven promotion and standing admission on separate connections", async () => {
  const trip = await createScenario();
  const [student, first, second] = await Promise.all([
    createUser("STUDENT", "Race Candidate"), createUser("STUDENT", "Race Holder One"), createUser("STUDENT", "Race Holder Two"),
  ]);
  const later = { tripId: trip.tripId, boardingTripStopId: trip.stopIds[1]!, dropOffTripStopId: trip.stopIds[2]! };
  const advance = fixed(new Date(trip.departure.getTime() - 60 * 60_000));
  const held = await createReservedBooking(studentActor(first), later, advance);
  await createReservedBooking(studentActor(second), later, advance);
  const wait = await joinJourneyWaitlist(studentActor(student), later, advance);
  // A legacy pending intent picked the origin while the waitlist used a later stop.
  // This makes all three write paths compete without relying on different wall clocks.
  const intent = await prisma.walkInIntent.create({ data: {
    tripId: trip.tripId, studentId: student, boardingTripStopId: trip.stopIds[0]!,
    dropOffTripStopId: trip.stopIds[2]!, issuedAt: advance.now(), expiresAt: new Date(trip.departure.getTime() + 86_400_000),
  } });
  const now = await startBoarding(trip);
  let outcomes: Promise<PromiseSettledResult<unknown>[]> | undefined;
  await prisma.$transaction(async (locker) => {
    await locker.$queryRaw`SELECT id FROM "Trip" WHERE id = ${trip.tripId} FOR UPDATE`;
    const [holder] = await locker.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
    outcomes = Promise.allSettled([
      createReservedBooking(studentActor(student), later, fixed(now)),
      cancelReservedBooking(studentActor(first), held.id, fixed(now)),
      boardManually(driverActor(trip.driverId), trip.tripId, { kind: "WALK_IN", walkInIntentId: intent.id, identityCardConfirmed: true }, fixed(now)),
    ]);
    const deadline = Date.now() + 3_000;
    for (;;) {
      const [result] = await locker.$queryRaw<Array<{ total: number }>>`
        WITH RECURSIVE waiters(pid) AS (
          SELECT ${holder!.pid}::int
          UNION SELECT a.pid FROM pg_stat_activity a JOIN waiters w ON w.pid = ANY(pg_blocking_pids(a.pid))
        ) SELECT count(*)::int - 1 AS total FROM waiters
      `;
      if (result?.total === 3) break;
      if (Date.now() >= deadline) assert.fail("Expected three independent PostgreSQL connections behind the Trip lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }, { timeout: 8_000 });
  const results = await outcomes;
  assert.equal(results?.[1]?.status, "fulfilled");
  const [bookings, walks, queued, request] = await Promise.all([
    prisma.booking.findMany({ where: { tripId: trip.tripId, studentId: student, status: "CONFIRMED" }, include: { reservedSeatSegments: true } }),
    prisma.walkInJourney.findMany({ where: { tripId: trip.tripId, studentId: student }, include: { standingClaims: true } }),
    prisma.waitlistEntry.findUniqueOrThrow({ where: { id: wait.id } }),
    prisma.walkInIntent.findUniqueOrThrow({ where: { id: intent.id } }),
  ]);
  assert.equal(bookings.length + walks.length, 1);
  assert.equal(queued.status, bookings.length ? "PROMOTED" : "CANCELLED");
  assert.equal(request.status, walks.length ? "BOARDED" : "CANCELLED");
  assert.equal(bookings[0]?.reservedSeatSegments.length ?? 0, bookings.length);
  assert.equal(walks[0]?.standingClaims.length ?? 0, 2 * walks.length);
});

it("reverses only the current unused arrival and records before, after and actor", async () => {
  const scenario = await createScenario();
  const admin = await createUser("ADMIN", "Arrival Reviewer");
  const driver = driverActor(scenario.driverId);
  await startBoarding(scenario);
  await progressTrip(driver, scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
  const arrival = new Date(scenario.departure.getTime() + 10 * 60_000);
  await progressTrip(driver, scenario.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(arrival));
  const correction = { action: "CORRECT_ARRIVAL", confirmed: true, stopId: scenario.stopIds[1]!, expectedArrival: arrival.toISOString(), reason: "Driver confirmed incorrect stop arrival" } as const;
  await assert.rejects(progressTrip(driver, scenario.tripId, correction, fixed(arrival)), (error: unknown) => error instanceof ApplicationError && error.code === "FORBIDDEN");
  await progressTrip({ userId: admin, role: "ADMIN" }, scenario.tripId, correction, fixed(arrival));
  const audit = await prisma.tripStatusHistory.findFirstOrThrow({ where: { tripId: scenario.tripId, operationalAction: "ARRIVAL_CORRECTED" } });
  assert.equal(audit.actorId, admin);
  assert.deepEqual(audit.progressBefore, { actualArrival: arrival.toISOString(), boardingStartedAt: arrival.toISOString() });
  assert.deepEqual(audit.progressAfter, { actualArrival: null, boardingStartedAt: null });
  const original = await prisma.tripStatusHistory.findFirstOrThrow({ where: { tripId: scenario.tripId, operationalAction: "STOP_ARRIVED" } });
  assert.equal(original.actorId, driver.userId);
  assert.equal(original.affectedTripStopId, correction.stopId);
  assert.deepEqual(original.progressAfter, { actualArrival: arrival.toISOString(), boardingStartedAt: arrival.toISOString() });
  assert.equal((await prisma.tripStop.findUniqueOrThrow({ where: { id: correction.stopId } })).actualArrival, null);
  await assert.rejects(progressTrip({ userId: admin, role: "ADMIN" }, scenario.tripId, correction, fixed(arrival)), /Arrival cannot be reversed/);
});

it("rejects reversal after standing admission and persists explicit visual verification", async () => {
  const scenario = await createScenario();
  const [student, admin] = await Promise.all([createUser("STUDENT", "Dependent Rider"), createUser("ADMIN", "Correction Reviewer")]);
  const intent = await createIntent(student, scenario, 1, 2);
  await startBoarding(scenario);
  await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "DEPART_CURRENT_STOP" }, fixed(scenario.departure));
  const arrival = new Date(scenario.departure.getTime() + 10 * 60_000);
  await progressTrip(driverActor(scenario.driverId), scenario.tripId, { action: "ARRIVE_NEXT_STOP" }, fixed(arrival));
  await boardManually(driverActor(scenario.driverId), scenario.tripId, { kind: "WALK_IN", walkInIntentId: intent.id, identityCardConfirmed: true }, fixed(arrival));
  const journey = await prisma.walkInJourney.findUniqueOrThrow({ where: { walkInIntentId: intent.id } });
  assert.equal(journey.identityCardVerifiedAt?.toISOString(), arrival.toISOString());
  await assert.rejects(progressTrip({ userId: admin, role: "ADMIN" }, scenario.tripId, {
    action: "CORRECT_ARRIVAL", confirmed: true, stopId: scenario.stopIds[1]!, expectedArrival: arrival.toISOString(), reason: "An arrival with dependent records",
  }, fixed(arrival)), /Arrival cannot be reversed/);
  assert.equal(await prisma.standingSegmentClaim.count({ where: { walkInJourneyId: journey.id } }), 1);
});

it("finalizes stale unserved requests once and preserves a real delayed boarding opportunity", async () => {
  const [stale, delayed] = await Promise.all([createScenario(), createScenario()]);
  const [first, second] = await Promise.all([createUser("STUDENT", "Stale Request"), createUser("STUDENT", "Delayed Request")]);
  const expired = await createIntent(first, stale);
  const active = await createIntent(second, delayed);
  await startBoarding(delayed);
  const now = new Date(Math.max(stale.departure.getTime(), delayed.departure.getTime()) + productPolicy.walkInStaleAfterMs + 1_000);
  await reconcilePassengerRequestsRecord(now, productPolicy);
  await reconcilePassengerRequestsRecord(now, productPolicy);
  const [closed, open] = await Promise.all([expired.id, active.id].map((id) => prisma.walkInIntent.findUniqueOrThrow({ where: { id } })));
  assert.equal(closed?.status, "EXPIRED");
  assert.equal(closed?.outcomeReason, "STALE_SERVICE");
  assert.equal(open?.status, "PENDING");
  assert.ok(await issueWalkInPass(studentActor(second), active.id, fixed(now)));
});

it("reuses the same full request and admits it only after standing capacity is available", async () => {
  const scenario = await createScenario();
  const [first, second] = await Promise.all([createUser("STUDENT", "First Standing"), createUser("STUDENT", "Retry Standing")]);
  const holder = await createIntent(first, scenario);
  const waiting = await createIntent(second, scenario);
  const now = await startBoarding(scenario);
  const boarded = requireWalkInBoarded(await boardIntent(first, scenario, holder.id, now));
  assert.equal((await boardIntent(second, scenario, waiting.id, now)).outcome, "FULL");
  assert.equal((await createIntent(second, scenario)).id, waiting.id);
  // Retire a synthetic test allocation to exercise the retry branch at the same open stop.
  await prisma.$transaction([
    prisma.standingSegmentClaim.deleteMany({ where: { walkInJourneyId: boarded.walkInJourneyId } }),
    prisma.walkInJourney.delete({ where: { id: boarded.walkInJourneyId } }),
    prisma.walkInIntent.update({ where: { id: holder.id }, data: { status: "CANCELLED", outcomeReason: "FIXTURE_RELEASE" } }),
  ]);
  const retried = requireWalkInBoarded(await boardIntent(second, scenario, waiting.id, now));
  assert.equal(retried.walkInIntentId, waiting.id);
  assert.equal(await prisma.walkInIntent.count({ where: { tripId: scenario.tripId, studentId: second } }), 1);
  assert.equal(await prisma.standingSegmentClaim.count({ where: { walkInJourneyId: retried.walkInJourneyId } }), 2);
});

it("sends one durable timetable reminder during concurrent catch-up and skips other outcomes", async () => {
  const eligible = await createScenario();
  const cancelled = await createScenario();
  const boarded = await createScenario();
  const studentA = await createUser("STUDENT", "Eligible reminder");
  const studentB = await createUser("STUDENT", "Cancelled reminder");
  const studentC = await createUser("STUDENT", "Boarded reminder");
  const reminderBooking = await reserve(studentA, eligible);
  await reserve(studentB, cancelled);
  const boardedBooking = await reserve(studentC, boarded);
  const admin = await createUser("ADMIN", "Reminder operations");
  const now = new Date(eligible.departure.getTime() - 10 * 60_000);
  await cancelTrip({ userId: admin, role: "ADMIN" }, cancelled.tripId, { reason: "Synthetic cancellation" }, fixed(now));
  const boardingAt = await startBoarding(boarded);
  await boardManually(
    driverActor(boarded.driverId), boarded.tripId,
    { kind: "RESERVED", bookingId: boardedBooking.id, identityCardConfirmed: true },
    fixed(boardingAt),
  );
  await Promise.all([reconcileDepartureReminders(now), reconcileDepartureReminders(now)]);
  const notices = await prisma.notification.findMany({ where: {
    type: "DEPARTURE_REMINDER", userId: { in: [studentA, studentB, studentC] },
  } });
  assert.equal(notices.length, 1);
  assert.equal(notices[0]?.deduplicationKey, `departure-reminder:${reminderBooking.id}`);
  assert.equal(notices[0]?.userId, studentA);
});

it("audits suspension and reactivation once while preserving a Student reservation", async () => {
  const scenario = await createScenario();
  const student = await createUser("STUDENT", "Status preservation");
  const administrator = await createUser("ADMIN", "Status administrator");
  const adminActor = { userId: administrator, role: "ADMIN" };
  const booking = await reserve(student, scenario);
  await assert.rejects(readStudentAccount(studentActor(student), student), { code: "FORBIDDEN" });
  const original = await prisma.user.findUniqueOrThrow({ where: { id: student } });
  await Promise.all([
    setStudentAccountStatus(adminActor, student, false, "Confirmed synthetic account review"),
    setStudentAccountStatus(adminActor, student, false, "Confirmed synthetic account review"),
  ]);
  const suspended = await readStudentAccount(adminActor, student);
  assert.equal(suspended.reservationEligible, false);
  assert.equal(suspended.bookings[0]?.id, booking.id);
  assert.equal(suspended.studentStatusHistory.length, 1);
  assert.equal(suspended.studentStatusHistory[0]?.actor.name, "Phase 5 Status administrator");
  await setStudentAccountStatus(adminActor, student, true, "Fixture review completed");
  const active = await readStudentAccount(adminActor, student);
  assert.equal(active.reservationEligible, true);
  assert.equal(active.studentStatusHistory.length, 2);
  assert.deepEqual(active.studentStatusHistory.map(({ active }) => active), [true, false]);
  assert.ok((await listStudentAccounts(adminActor, original.studentId!, 1)).students.some(({ id }) => id === student));
  const current = await prisma.user.findUniqueOrThrow({ where: { id: student } });
  assert.equal(current.sessionVersion, original.sessionVersion + 2);
});

it("keeps a delayed standing journey valid across MYT midnight and refuses zero standing capacity", async () => {
  const departure = new Date("2026-12-14T15:58:00.000Z");
  const [delayed, seatedOnly] = await Promise.all([createScenario(1, departure), createScenario(0, departure)]);
  const student = await createUser("STUDENT", "Midnight standing rider");
  await assert.rejects(createIntent(student, seatedOnly), /not open/);
  const request = await createIntent(student, delayed);
  assert.equal((await createIntent(student, delayed)).id, request.id);
  const afterMidnight = new Date("2026-12-14T16:06:00.000Z");
  await progressTrip(driverActor(delayed.driverId), delayed.tripId, { action: "START_BOARDING" }, fixed(afterMidnight));
  assert.equal((await boardIntent(student, delayed, request.id, afterMidnight)).outcome, "BOARDED");
  assert.equal(await prisma.walkInIntent.count({ where: { studentId: student } }), 1);
  assert.equal(await prisma.standingSegmentClaim.count({ where: { tripId: delayed.tripId } }), 2);
  assert.equal(await prisma.standingSegmentClaim.count({ where: { tripId: seatedOnly.tripId } }), 0);
});

it("records distinct credit and conflicting journey reasons when boarding closes the waitlist", async () => {
  const departure = new Date("2026-12-14T15:58:00.000Z");
  const [primary, overlap] = await Promise.all([createScenario(1, departure), createScenario(1, departure)]);
  const [holderA, holderB, restricted, conflict] = await Promise.all(
    ["First seat", "Second seat", "Restricted wait", "Conflicting wait"].map((name) => createUser("STUDENT", name)),
  );
  await reserve(holderA, primary);
  const request = {
    tripId: primary.tripId, boardingTripStopId: primary.stopIds[0]!, dropOffTripStopId: primary.stopIds[2]!,
  };
  const clock = fixed(new Date(departure.getTime() - 55 * 60_000));
  await createReservedBooking(studentActor(holderB), request, clock);
  const creditWait = await joinJourneyWaitlist(studentActor(restricted), request, clock);
  const conflictWait = await joinJourneyWaitlist(studentActor(conflict), request, clock);
  await prisma.user.update({ where: { id: restricted }, data: { creditScore: 35 } });
  await reserve(conflict, overlap);
  await startBoarding(primary);
  const entries = await prisma.waitlistEntry.findMany({ where: { id: { in: [creditWait.id, conflictWait.id] } } });
  const reasons = new Map(entries.map(({ id, status, outcomeReason }) => [id, [status, outcomeReason]]));
  assert.deepEqual(reasons.get(creditWait.id), ["EXPIRED", "CREDIT_RESTRICTED"]);
  assert.deepEqual(reasons.get(conflictWait.id), ["EXPIRED", "PASSENGER_ENTITLEMENT_CONFLICT"]);
});
