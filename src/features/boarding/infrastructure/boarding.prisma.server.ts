import "server-only";

import { Prisma, type CheckInMethod } from "@prisma/client";

import type { TripProgressInput } from "../contracts/boarding.schemas";
import { earliestNormalDeparture, evaluateBoardingEligibility } from "../domain/boarding-policy";
import { assertTripTransition, resolveDriverOperation } from "@/features/trips/public";
import { promoteCompatibleWaitlistInTransaction } from "@/features/bookings/server";
import { processNoShowsAtTripStopInTransaction } from "@/features/penalties/server";
import { productPolicy, type ProductPolicy } from "@/shared/config/policies";
import { originServiceState, originRequestsSuspended } from "@/shared/domain/origin-service";
import { findPassengerEntitlementConflict, lockPassengerRecords, lockTripPassengerRecords } from "@/shared/db/passenger-entitlement.server";
import { reconcileCredit } from "@/shared/db/student-credit.server";
import { lockScheduleKey } from "@/shared/db/schedule-lock.server";
import { notifyTripChange } from "@/shared/db/trip-change-notices.server";
import { formatMytDateTime } from "@/shared/time/operational-time";
import { prisma } from "@/shared/db/prisma.server";
import { deriveJourneySegments } from "@/shared/domain/journey-segments";

type Transaction = Prisma.TransactionClient;

export type BoardingFailure =
  | "ACTOR_FORBIDDEN"
  | "TRIP_NOT_FOUND"
  | "UNASSIGNED_TRIP"
  | "BOOKING_NOT_FOUND"
  | "INTENT_NOT_FOUND"
  | "JOURNEY_NOT_FOUND"
  | "WRONG_TRIP"
  | "TOKEN_RECORD_MISMATCH"
  | "INVALID_STATE"
  | "INVALID_JOURNEY"
  | "BOARDING_CLOSED"
  | "ALIGHTING_NOT_ALLOWED"
  | "ILLEGAL_TRIP_TRANSITION"
  | "DUTY_UNAVAILABLE"
  | "EARLY_DEPARTURE"
  | "UNSAFE_CORRECTION";

export class BoardingPersistenceError extends Error {
  constructor(readonly code: BoardingFailure) {
    super(code);
    this.name = "BoardingPersistenceError";
  }
}

export interface BoardingActorRecord {
  readonly userId: string;
  readonly role: string;
}

export interface ExpectedPassRecord {
  readonly studentId: string;
  readonly tripId: string;
}

async function lockTrip(transaction: Transaction, tripId: string): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new BoardingPersistenceError("TRIP_NOT_FOUND");
}

async function authorizeOperator(
  transaction: Transaction,
  actor: BoardingActorRecord,
  tripId: string,
) {
  const [liveActor, trip] = await Promise.all([
    transaction.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, role: true, disabledAt: true },
    }),
    transaction.trip.findUnique({
      where: { id: tripId },
      select: { id: true, busId: true, driverId: true, status: true, standingCapacity: true },
    }),
  ]);
  if (!liveActor || liveActor.disabledAt || (liveActor.role !== "DRIVER" && liveActor.role !== "ADMIN")) {
    throw new BoardingPersistenceError("ACTOR_FORBIDDEN");
  }
  if (!trip) throw new BoardingPersistenceError("TRIP_NOT_FOUND");
  if (liveActor.role === "DRIVER" && trip.driverId !== liveActor.id) {
    throw new BoardingPersistenceError("UNASSIGNED_TRIP");
  }
  if (liveActor.role === "DRIVER" && (trip.status === "BOARDING" || trip.status === "DEPARTED")) {
    const conflict = await transaction.trip.findFirst({ where: {
      id: { not: tripId }, status: { in: ["BOARDING", "DEPARTED"] },
      OR: [{ driverId: liveActor.id }, { busId: trip.busId }],
    }, select: { id: true } });
    if (conflict) throw new BoardingPersistenceError("DUTY_UNAVAILABLE");
  }
  return { actor: liveActor, trip };
}

function assertExpectedPass(
  expected: ExpectedPassRecord | undefined,
  actual: { studentId: string; tripId: string },
): void {
  if (
    expected &&
    (expected.studentId !== actual.studentId || expected.tripId !== actual.tripId)
  ) {
    throw new BoardingPersistenceError("TOKEN_RECORD_MISMATCH");
  }
}

function assertBoardable(
  now: Date,
  tripStatus: "NOT_STARTED" | "BOARDING" | "DEPARTED" | "ARRIVED" | "CANCELLED",
  stop: {
    plannedDeparture: Date;
    actualArrival: Date | null;
    actualDeparture: Date | null;
    passedAt: Date | null;
  },
): void {
  const eligibility = evaluateBoardingEligibility(now, tripStatus, stop);
  if (!eligibility.allowed) {
    throw new BoardingPersistenceError("BOARDING_CLOSED");
  }
}

export async function boardReservedRecord(
  actor: BoardingActorRecord,
  tripId: string,
  bookingId: string,
  method: CheckInMethod,
  now: Date,
  _policy: ProductPolicy,
  expectedPass?: ExpectedPassRecord,
) {
  return prisma.$transaction(async (transaction) => {
    await lockTrip(transaction, tripId);
    const { trip, actor: liveActor } = await authorizeOperator(transaction, actor, tripId);
    const booking = await transaction.booking.findUnique({
      where: { id: bookingId },
      include: {
        boardingTripStop: true,
        dropOffTripStop: true,
        reservedSeatSegments: true,
        student: { select: { id: true, name: true, studentId: true } },
        tripSeat: { select: { seatNumber: true } },
      },
    });
    if (!booking) throw new BoardingPersistenceError("BOOKING_NOT_FOUND");
    if (booking.tripId !== tripId) throw new BoardingPersistenceError("WRONG_TRIP");
    assertExpectedPass(expectedPass, booking);
    if (booking.checkedInAt) {
      return {
        outcome: "ALREADY_BOARDED" as const,
        tripId,
        bookingId: booking.id,
        passengerName: booking.student.name,
        studentId: booking.student.studentId,
        seatNumber: booking.tripSeat.seatNumber,
      };
    }
    if (booking.status !== "CONFIRMED") {
      throw new BoardingPersistenceError("INVALID_STATE");
    }
    assertBoardable(now, trip.status, booking.boardingTripStop);
    await lockPassengerRecords(transaction, [booking.studentId]);
    const previousRide = await transaction.walkInJourney.findFirst({ where: { tripId, studentId: booking.studentId }, select: { id: true } });
    if (previousRide) throw new BoardingPersistenceError("INVALID_STATE");
    const segments = await transaction.tripSegment.findMany({
      where: { tripId },
      orderBy: { position: "asc" },
      select: { id: true, tripId: true, position: true },
    });
    const traversed = deriveJourneySegments(
      booking.boardingTripStop,
      booking.dropOffTripStop,
      segments,
    );
    const claimed = new Set(
      booking.reservedSeatSegments.map((claim) => claim.tripSegmentId),
    );
    if (!traversed.every((segment) => claimed.has(segment.id))) {
      throw new BoardingPersistenceError("INVALID_JOURNEY");
    }

    await transaction.booking.update({
      where: { id: booking.id },
      data: { checkedInAt: now, checkInMethod: method, checkedInById: liveActor.id, identityCardVerifiedAt: method === "MANUAL" ? now : null },
    });
    return {
      outcome: "BOARDED" as const,
      tripId,
      bookingId: booking.id,
      passengerName: booking.student.name,
      studentId: booking.student.studentId,
      seatNumber: booking.tripSeat.seatNumber,
    };
  });
}

async function prepareManualWalkIn(
  transaction: Transaction,
  tripId: string,
  tripStatus: Parameters<typeof evaluateBoardingEligibility>[1],
  input: { studentId: string; dropOffTripStopId: string },
  now: Date,
  policy: ProductPolicy,
) {
  const student = await transaction.user.findFirst({ where: { studentId: input.studentId, role: "STUDENT", disabledAt: null }, select: { id: true } });
  if (!student) throw new BoardingPersistenceError("INTENT_NOT_FOUND");
  const boarding = await transaction.tripStop.findFirst({ where: {
    tripId, actualArrival: { not: null }, actualDeparture: null, passedAt: null,
  } });
  if (!boarding) throw new BoardingPersistenceError("BOARDING_CLOSED");
  assertBoardable(now, tripStatus, boarding);
  const dropOff = await transaction.tripStop.findFirst({ where: {
    id: input.dropOffTripStopId, tripId, position: { gt: boarding.position },
  } });
  if (!dropOff) throw new BoardingPersistenceError("INVALID_JOURNEY");
  const matching = await transaction.walkInIntent.findFirst({ where: {
    tripId, studentId: student.id, boardingTripStopId: boarding.id, dropOffTripStopId: dropOff.id,
    status: { in: ["PENDING", "REJECTED_FULL", "BOARDED"] }, outcomeReason: null,
  }, orderBy: [{ issuedAt: "asc" }, { id: "asc" }] });
  if (matching) return matching.id;
  await transaction.walkInIntent.updateMany({ where: {
    tripId, studentId: student.id, status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null,
  }, data: { status: "CANCELLED", outcomeReason: "JOURNEY_REPLACED" } });
  const intent = await transaction.walkInIntent.create({ data: {
    tripId, studentId: student.id, boardingTripStopId: boarding.id, dropOffTripStopId: dropOff.id,
    issuedAt: now, expiresAt: new Date(Math.max(boarding.plannedDeparture.getTime(), now.getTime()) + policy.walkInStaleAfterMs),
  } });
  return intent.id;
}

export async function admitWalkInRecord(
  actor: BoardingActorRecord,
  tripId: string,
  intentIdOrCard: string | { studentId: string; dropOffTripStopId: string },
  method: CheckInMethod,
  now: Date,
  policy: ProductPolicy,
  expectedPass?: ExpectedPassRecord,
) {
  return prisma.$transaction(async (transaction) => {
    await lockTrip(transaction, tripId);
    const { trip, actor: liveActor } = await authorizeOperator(transaction, actor, tripId);
    if (trip.standingCapacity === 0 && typeof intentIdOrCard !== "string") throw new BoardingPersistenceError("INVALID_STATE");
    const intentId = typeof intentIdOrCard === "string" ? intentIdOrCard : await prepareManualWalkIn(transaction, tripId, trip.status, intentIdOrCard, now, policy);
    const intent = await transaction.walkInIntent.findUnique({
      where: { id: intentId },
      include: {
        boardingTripStop: true,
        dropOffTripStop: true,
        journey: { include: { standingClaims: true } },
        student: { select: { id: true, name: true, studentId: true } },
      },
    });
    if (!intent) throw new BoardingPersistenceError("INTENT_NOT_FOUND");
    if (intent.tripId !== tripId) throw new BoardingPersistenceError("WRONG_TRIP");
    assertExpectedPass(expectedPass, intent);
    if (intent.journey) {
      return {
        outcome: "ALREADY_BOARDED" as const,
        tripId,
        walkInIntentId: intent.id,
        walkInJourneyId: intent.journey.id,
        passengerName: intent.student.name,
        studentId: intent.student.studentId,
        claimsCreated: intent.journey.standingClaims.length,
      };
    }
    if (!["PENDING", "REJECTED_FULL"].includes(intent.status) || intent.outcomeReason !== null) {
      throw new BoardingPersistenceError("INVALID_STATE");
    }
    assertBoardable(now, trip.status, intent.boardingTripStop);
    await lockPassengerRecords(transaction, [intent.studentId]);
    if (await findPassengerEntitlementConflict(transaction, intent.studentId, {
      tripId, start: intent.boardingTripStop.plannedDeparture, end: intent.dropOffTripStop.plannedArrival,
    })) throw new BoardingPersistenceError("INVALID_STATE");

    const allSegments = await transaction.tripSegment.findMany({
      where: { tripId },
      orderBy: { position: "asc" },
      select: { id: true, tripId: true, position: true },
    });
    const traversed = deriveJourneySegments(
      intent.boardingTripStop,
      intent.dropOffTripStop,
      allSegments,
    );
    const ids = traversed.map((segment) => segment.id);
    if (ids.length === 0) throw new BoardingPersistenceError("INVALID_JOURNEY");
    const lockedSegmentIds = Prisma.join(
      ids.map((segmentId) => Prisma.sql`${segmentId}::uuid`),
    );

    await transaction.$queryRaw`
      SELECT "id"
      FROM "TripSegment"
      WHERE "tripId" = ${tripId}
        AND "id" IN (${lockedSegmentIds})
      ORDER BY "position" ASC
      FOR UPDATE
    `;
    const counts = await transaction.standingSegmentClaim.groupBy({
      by: ["tripSegmentId"],
      where: { tripId, tripSegmentId: { in: ids } },
      _count: { id: true },
    });
    const countBySegment = new Map(
      counts.map((count) => [count.tripSegmentId, count._count.id]),
    );
    if (
      ids.some(
        (segmentId) =>
          (countBySegment.get(segmentId) ?? 0) >= trip.standingCapacity,
      )
    ) {
      await transaction.walkInIntent.update({
        where: { id: intent.id },
        data: { status: "REJECTED_FULL" },
      });
      return {
        outcome: "FULL" as const,
        tripId,
        walkInIntentId: intent.id,
      };
    }

    const journeyData: Prisma.WalkInJourneyUncheckedCreateInput = {
      walkInIntentId: intent.id,
      studentId: intent.studentId,
      tripId,
      boardingTripStopId: intent.boardingTripStopId,
      dropOffTripStopId: intent.dropOffTripStopId,
      boardedAt: now,
      boardingMethod: method,
      boardedById: liveActor.id,
      identityCardVerifiedAt: method === "MANUAL" ? now : null,
    };
    const journey = await transaction.walkInJourney.create({
      data: journeyData,
    });
    await transaction.standingSegmentClaim.createMany({
      data: ids.map((tripSegmentId) => ({
        walkInJourneyId: journey.id,
        tripId,
        tripSegmentId,
      })),
    });
    await transaction.walkInIntent.update({
      where: { id: intent.id },
      data: { status: "BOARDED" },
    });
    await transaction.waitlistEntry.updateMany({
      where: { tripId, studentId: intent.studentId, status: "WAITING" },
      data: { status: "CANCELLED", outcomeReason: "WALK_IN_BOARDED" },
    });
    return {
      outcome: "BOARDED" as const,
      tripId,
      walkInIntentId: intent.id,
      walkInJourneyId: journey.id,
      passengerName: intent.student.name,
      studentId: intent.student.studentId,
      claimsCreated: ids.length,
    };
  });
}

function assertCurrentDropOff(
  stop: {
    actualArrival: Date | null;
    actualDeparture: Date | null;
    passedAt: Date | null;
  },
): void {
  if (!stop.actualArrival || stop.actualDeparture || stop.passedAt) {
    throw new BoardingPersistenceError("ALIGHTING_NOT_ALLOWED");
  }
}

export async function confirmAlightingRecord(
  actor: BoardingActorRecord,
  tripId: string,
  kind: "RESERVED" | "WALK_IN",
  recordId: string,
  method: "QR" | "MANUAL",
  now: Date,
  expectedPass?: ExpectedPassRecord,
) {
  return prisma.$transaction(async (transaction) => {
    await lockTrip(transaction, tripId);
    await authorizeOperator(transaction, actor, tripId);
    if (kind === "RESERVED") {
      const booking = await transaction.booking.findUnique({
        where: { id: recordId },
        include: { dropOffTripStop: true },
      });
      if (!booking) throw new BoardingPersistenceError("BOOKING_NOT_FOUND");
      if (booking.tripId !== tripId) throw new BoardingPersistenceError("WRONG_TRIP");
      assertExpectedPass(expectedPass, booking);
      if (booking.actualAlightedAt) {
        return { outcome: "ALREADY_ALIGHTED" as const, tripId, kind, recordId };
      }
      if (!booking.checkedInAt || booking.status !== "CONFIRMED") {
        throw new BoardingPersistenceError("INVALID_STATE");
      }
      assertCurrentDropOff(booking.dropOffTripStop);
      await transaction.booking.update({
        where: { id: booking.id },
        data: {
          status: "COMPLETED",
          actualAlightedAt: now,
          alightingMethod: method,
        },
      });
      return { outcome: "ALIGHTED" as const, tripId, kind, recordId };
    }

    const journey = await transaction.walkInJourney.findUnique({
      where: { id: recordId },
      include: { dropOffTripStop: true },
    });
    if (!journey) throw new BoardingPersistenceError("JOURNEY_NOT_FOUND");
    if (journey.tripId !== tripId) throw new BoardingPersistenceError("WRONG_TRIP");
    assertExpectedPass(expectedPass, journey);
    if (journey.actualAlightedAt) {
      return { outcome: "ALREADY_ALIGHTED" as const, tripId, kind, recordId };
    }
    if (journey.status !== "BOARDED") {
      throw new BoardingPersistenceError("INVALID_STATE");
    }
    assertCurrentDropOff(journey.dropOffTripStop);
    await transaction.walkInJourney.update({
      where: { id: journey.id },
      data: {
        status: "COMPLETED",
        actualAlightedAt: now,
        alightingMethod: method,
      },
    });
    return { outcome: "ALIGHTED" as const, tripId, kind, recordId };
  });
}

async function autoCompleteAtStop(
  transaction: Transaction,
  tripId: string,
  tripStopId: string,
  now: Date,
) {
  const [reserved, walkIn] = await Promise.all([
    transaction.booking.updateMany({
      where: {
        tripId,
        dropOffTripStopId: tripStopId,
        status: "CONFIRMED",
        checkedInAt: { not: null },
        actualAlightedAt: null,
      },
      data: {
        status: "COMPLETED",
        actualAlightedAt: now,
        alightingMethod: "AUTO_PLANNED_STOP",
      },
    }),
    transaction.walkInJourney.updateMany({
      where: {
        tripId,
        dropOffTripStopId: tripStopId,
        status: "BOARDED",
        actualAlightedAt: null,
      },
      data: {
        status: "COMPLETED",
        actualAlightedAt: now,
        alightingMethod: "AUTO_PLANNED_STOP",
      },
    }),
  ]);
  return { reserved: reserved.count, walkIn: walkIn.count };
}

async function expireWaitlistAtBoarding(transaction: Transaction, tripId: string, tripStopId: string, now: Date, policy: ProductPolicy) {
  await lockTripPassengerRecords(transaction, tripId);
  const entries = await transaction.waitlistEntry.findMany({
    where: { tripId, boardingTripStopId: tripStopId, status: "WAITING" },
    include: { student: { select: { creditScore: true, disabledAt: true } }, boardingTripStop: true, dropOffTripStop: true },
  });
  for (const entry of entries) {
    const conflict = await findPassengerEntitlementConflict(transaction, entry.studentId, {
      tripId, start: entry.boardingTripStop.plannedDeparture, end: entry.dropOffTripStop.plannedArrival,
    });
    const credit = await reconcileCredit(transaction, entry.studentId, now, policy);
    const outcomeReason = entry.student.disabledAt ? "ACCOUNT_INACTIVE" : (credit?.creditScore ?? entry.student.creditScore) < policy.bookingRestrictionBelowCredit
      ? "CREDIT_RESTRICTED"
      : conflict ? "PASSENGER_ENTITLEMENT_CONFLICT" : "BOARDING_CAPACITY_CLOSED";
    await transaction.waitlistEntry.update({ where: { id: entry.id }, data: { status: "EXPIRED", outcomeReason } });
    await transaction.notification.create({ data: {
      userId: entry.studentId, type: "WAITLIST_EXPIRED", contextPath: "/student?view=journeys",
      message: outcomeReason === "ACCOUNT_INACTIVE" ? "Your waitlist expired at boarding while your account was suspended."
        : outcomeReason === "CREDIT_RESTRICTED" ? "Your waitlist expired at boarding while your credit was below the reservation threshold."
        : conflict ? "Your waitlist expired at boarding because of another confirmed journey."
          : "Boarding began before a seat could be assigned to your waitlist request.",
      deduplicationKey: `waitlist-expired:${entry.id}`,
    } });
  }
}

export async function reconcilePassengerRequestsRecord(now: Date, policy: ProductPolicy) {
  const candidates = await prisma.tripStop.findMany({
    where: { OR: [
      { boardingWaitlistEntries: { some: { status: "WAITING" } }, OR: [
        { boardingStartedAt: { not: null } }, { actualDeparture: { not: null } }, { passedAt: { not: null } },
      ] },
      { boardingWalkInIntents: { some: { status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null } }, OR: [
        { actualDeparture: { not: null } }, { passedAt: { not: null } },
        { actualArrival: null, plannedDeparture: { lte: new Date(now.getTime() - policy.walkInStaleAfterMs) } },
      ] },
    ] },
    orderBy: [{ plannedDeparture: "asc" }, { id: "asc" }], take: 100,
    select: { id: true, tripId: true },
  });
  for (const candidate of candidates) {
    await prisma.$transaction(async (transaction) => {
      await lockTrip(transaction, candidate.tripId);
      const stop = await transaction.tripStop.findUniqueOrThrow({ where: { id: candidate.id } });
      const left = stop.actualDeparture || stop.passedAt;
      if (stop.boardingStartedAt || left) await expireWaitlistAtBoarding(transaction, candidate.tripId, stop.id, now, policy);
      if (!left && (stop.actualArrival || now.getTime() - stop.plannedDeparture.getTime() < policy.walkInStaleAfterMs)) return;
      await transaction.walkInIntent.updateMany({ where: { boardingTripStopId: stop.id, status: "PENDING" },
        data: { status: "EXPIRED", outcomeReason: left ? "STOP_DEPARTED" : "STALE_SERVICE" },
      });
      await transaction.walkInIntent.updateMany({ where: { boardingTripStopId: stop.id, status: "REJECTED_FULL", outcomeReason: null },
        data: { outcomeReason: left ? "FINAL_CAPACITY_REJECTION" : "STALE_SERVICE" },
      });
    });
  }
  return [...new Set(candidates.map(({ tripId }) => tripId))];
}

export async function progressTripRecord(
  actor: BoardingActorRecord,
  tripId: string,
  input: TripProgressInput,
  now: Date,
  policy: ProductPolicy,
) {
  return prisma.$transaction(async (transaction) => {
    let lockedBusId: string | undefined;
    if (input.action === "START_BOARDING") {
      const assignment = await transaction.trip.findUnique({ where: { id: tripId }, select: { busId: true } });
      if (!assignment) throw new BoardingPersistenceError("TRIP_NOT_FOUND");
      lockedBusId = assignment.busId;
      await lockScheduleKey(transaction, `bus:${lockedBusId}`);
      const current = await transaction.trip.findUniqueOrThrow({ where: { id: tripId }, select: { driverId: true } });
      if (current.driverId) await lockScheduleKey(transaction, `driver:${current.driverId}`);
    }
    await lockTrip(transaction, tripId);
    const { actor: liveActor } = await authorizeOperator(transaction, actor, tripId);
    const trip = await transaction.trip.findUnique({
      where: { id: tripId },
      include: { tripStops: { orderBy: { position: "asc" } } },
    });
    if (!trip) throw new BoardingPersistenceError("TRIP_NOT_FOUND");

    if (input.action === "CORRECT_ARRIVAL") {
      if (liveActor.role !== "ADMIN") throw new BoardingPersistenceError("ACTOR_FORBIDDEN");
      const stop = trip.tripStops.find(({ id }) => id === input.stopId);
      const lastProgress = trip.tripStops.findLast(({ actualArrival, actualDeparture, passedAt }) => actualArrival || actualDeparture || passedAt);
      if (input.confirmed !== true || input.reason.trim().length < 10 || trip.status !== "DEPARTED" || !stop ||
          stop.id !== lastProgress?.id || stop.position === 0 || !stop.actualArrival || stop.actualDeparture || stop.passedAt ||
          stop.actualArrival.getTime() !== new Date(input.expectedArrival).getTime()) {
        throw new BoardingPersistenceError("UNSAFE_CORRECTION");
      }
      const stopId = stop.id;
      const [reservation, standing, wait, intent] = await Promise.all([
        transaction.booking.findFirst({ where: { tripId, OR: [
          { boardingTripStopId: stopId, checkedInAt: { not: null } },
          { dropOffTripStopId: stopId, actualAlightedAt: { not: null } },
          { boardingTripStopId: stopId, penalties: { some: {} } },
        ] }, select: { id: true } }),
        transaction.walkInJourney.findFirst({ where: { tripId, OR: [
          { boardingTripStopId: stopId }, { dropOffTripStopId: stopId, actualAlightedAt: { not: null } },
        ] }, select: { id: true } }),
        transaction.waitlistEntry.findFirst({ where: { tripId, boardingTripStopId: stopId, status: "EXPIRED" }, select: { id: true } }),
        transaction.walkInIntent.findFirst({ where: { tripId, boardingTripStopId: stopId, issuedAt: { gte: stop.actualArrival } }, select: { id: true } }),
      ]);
      if (reservation || standing || wait || intent) throw new BoardingPersistenceError("UNSAFE_CORRECTION");
      await transaction.tripStatusHistory.create({ data: {
        tripId, affectedTripStopId: stopId, fromStatus: trip.status, toStatus: trip.status,
        actorId: liveActor.id, reason: input.reason.trim(), occurredAt: now, operationalAction: "ARRIVAL_CORRECTED",
        progressBefore: { actualArrival: stop.actualArrival.toISOString(), boardingStartedAt: stop.boardingStartedAt?.toISOString() ?? null },
        progressAfter: { actualArrival: null, boardingStartedAt: null },
      } });
      await transaction.tripStop.update({ where: { id: stopId }, data: { actualArrival: null, boardingStartedAt: null } });
      return { trip, currentTripStopId: null, autoAlighted: { reserved: 0, walkIn: 0 } };
    }

    if (input.action === "CONFIRM_SERVICE") {
      if (liveActor.role !== "ADMIN") throw new BoardingPersistenceError("ACTOR_FORBIDDEN");
      const serviceTime = new Date(input.serviceTime);
      if (trip.status !== "NOT_STARTED" || serviceTime < now ||
          serviceTime.getTime() - now.getTime() > policy.walkInStaleAfterMs) {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      const updated = await transaction.trip.update({ where: { id: tripId }, data: { serviceConfirmedFor: serviceTime } });
      await transaction.tripStatusHistory.create({ data: {
        tripId, fromStatus: trip.status, toStatus: trip.status, actorId: liveActor.id, operationalAction: "SERVICE_CONFIRMED",
        reason: `Continuing service at ${serviceTime.toISOString()}: ${input.reason}`, occurredAt: now,
      } });
      await promoteCompatibleWaitlistInTransaction(transaction, tripId, now, policy);
      if (trip.serviceConfirmedFor?.getTime() !== serviceTime.getTime()) {
        await notifyTripChange(transaction, tripId, `Service is confirmed to continue. Expected start ${formatMytDateTime(serviceTime)} MYT.`);
      }
      return { trip: updated, autoAlighted: { reserved: 0, walkIn: 0 } };
    }

    if (input.action === "SET_DELAY") {
      if (trip.status === "ARRIVED" || trip.status === "CANCELLED") {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      const updated = await transaction.trip.update({
        where: { id: tripId },
        data: { delayMinutes: input.delayMinutes, delayReason: input.reason },
      });
      if (input.delayMinutes >= policy.importantDelayNotificationMinutes) {
        const affected = await transaction.user.findMany({
          where: {
            OR: [
              { bookings: { some: { tripId, status: "CONFIRMED" } } },
              { waitlistEntries: { some: { tripId, status: "WAITING" } } },
              { walkInIntents: { some: { tripId, status: "PENDING" } } },
            ],
          },
          select: { id: true },
        });
        if (affected.length > 0) {
          await transaction.notification.createMany({
            data: affected.map(({ id }) => ({
              userId: id,
              type: "TRIP_DELAYED" as const,
              message: `Expected operational delay: ${input.delayMinutes} minutes (${input.reason}). Actual departure timing will be recorded separately.`,
              contextPath: "/student?view=track",
              deduplicationKey: `trip-delay:${tripId}:${id}:${input.delayMinutes}`,
            })),
            skipDuplicates: true,
          });
        }
      }
      return { trip: updated, autoAlighted: { reserved: 0, walkIn: 0 } };
    }

    if (input.action === "START_BOARDING") {
      try {
        assertTripTransition(trip.status, "BOARDING");
      } catch {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      if (trip.busId !== lockedBusId || !trip.driverId || originRequestsSuspended(originServiceState(trip, now, policy))) {
        throw new BoardingPersistenceError("DUTY_UNAVAILABLE");
      }
      const [bus, driver, busyBus, duties] = await Promise.all([
        transaction.bus.findUnique({ where: { id: trip.busId }, select: { status: true, deletedAt: true } }),
        transaction.user.findUnique({ where: { id: trip.driverId }, select: { role: true, disabledAt: true } }),
        transaction.trip.findFirst({ where: { busId: trip.busId, status: { in: ["BOARDING", "DEPARTED"] } }, select: { id: true } }),
        transaction.trip.findMany({ where: { driverId: trip.driverId, status: { in: ["NOT_STARTED", "BOARDING", "DEPARTED"] } } }),
      ]);
      const duty = resolveDriverOperation({ driverId: trip.driverId, trips: duties, now, boardingOpenLeadMs: policy.boardingOpenLeadMs });
      if (bus?.status !== "ACTIVE" || bus.deletedAt || driver?.role !== "DRIVER" || driver.disabledAt || busyBus ||
          duties.some((other) => other.status === "BOARDING" || other.status === "DEPARTED") ||
          (liveActor.role === "DRIVER" && duty.currentTrip?.id !== tripId) ||
          (liveActor.role === "ADMIN" && !input.reason)) {
        throw new BoardingPersistenceError("DUTY_UNAVAILABLE");
      }
      const origin = trip.tripStops[0];
      if (!origin) throw new BoardingPersistenceError("INVALID_JOURNEY");
      const opensAt = origin.plannedDeparture.getTime() - policy.boardingOpenLeadMs;
      if (now.getTime() < opensAt) {
        throw new BoardingPersistenceError("BOARDING_CLOSED");
      }
      await transaction.tripStop.update({
        where: { id: origin.id },
        data: { actualArrival: origin.actualArrival ?? now, boardingStartedAt: now },
      });
      await transaction.tripStatusHistory.create({
        data: {
          tripId,
          fromStatus: trip.status,
          toStatus: "BOARDING",
          actorId: liveActor.id,
          reason: input.reason,
          occurredAt: now,
        },
      });
      const updated = await transaction.trip.update({
        where: { id: tripId },
        data: { status: "BOARDING" },
      });
      await expireWaitlistAtBoarding(transaction, tripId, origin.id, now, policy);
      return { trip: updated, currentTripStopId: origin.id, autoAlighted: { reserved: 0, walkIn: 0 } };
    }

    if (input.action === "ARRIVE_NEXT_STOP") {
      if (trip.status !== "DEPARTED") {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      if (trip.tripStops.some((stop) => stop.actualArrival && !stop.actualDeparture)) {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      const lastDeparted = [...trip.tripStops]
        .reverse()
        .find((stop) => stop.actualDeparture || stop.passedAt);
      const next = trip.tripStops.find(
        (stop) => stop.position === (lastDeparted?.position ?? -1) + 1,
      );
      if (!next) throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      await transaction.tripStop.update({
        where: { id: next.id },
        data: { actualArrival: now, boardingStartedAt: now },
      });
      await transaction.tripStatusHistory.create({ data: {
        tripId, affectedTripStopId: next.id, fromStatus: trip.status, toStatus: trip.status,
        actorId: liveActor.id, reason: input.reason, occurredAt: now, operationalAction: "STOP_ARRIVED",
        progressBefore: { actualArrival: null, boardingStartedAt: null },
        progressAfter: { actualArrival: now.toISOString(), boardingStartedAt: now.toISOString() },
      } });
      await expireWaitlistAtBoarding(transaction, tripId, next.id, now, policy);
      return { trip, currentTripStopId: next.id, autoAlighted: { reserved: 0, walkIn: 0 } };
    }

    const current = trip.tripStops.find(
      (stop) => stop.actualArrival && !stop.actualDeparture && !stop.passedAt,
    );
    if (!current || (trip.status !== "BOARDING" && trip.status !== "DEPARTED")) {
      throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
    }
    const isFinal = current.position === trip.tripStops.length - 1;
    const earliest = earliestNormalDeparture(current, policy);
    if (!isFinal && (!earliest || now < earliest)) {
      throw new BoardingPersistenceError("EARLY_DEPARTURE");
    }
    await transaction.tripStop.update({
      where: { id: current.id },
      data: { actualDeparture: now, passedAt: now },
    });
    await transaction.walkInIntent.updateMany({
      where: { tripId, boardingTripStopId: current.id, status: "PENDING" },
      data: { status: "EXPIRED", outcomeReason: "STOP_DEPARTED" },
    });
    await transaction.walkInIntent.updateMany({
      where: { tripId, boardingTripStopId: current.id, status: "REJECTED_FULL", outcomeReason: null },
      data: { outcomeReason: "FINAL_CAPACITY_REJECTION" },
    });
    const autoAlighted = await autoCompleteAtStop(transaction, tripId, current.id, now);
    const noShows = await processNoShowsAtTripStopInTransaction(
      transaction,
      tripId,
      current.id,
      now,
      policy,
    );
    const nextStatus = isFinal ? "ARRIVED" : "DEPARTED";
    if (nextStatus !== trip.status) {
      try {
        assertTripTransition(trip.status, nextStatus);
      } catch {
        throw new BoardingPersistenceError("ILLEGAL_TRIP_TRANSITION");
      }
      await transaction.tripStatusHistory.create({
        data: {
          tripId,
          fromStatus: trip.status,
          toStatus: nextStatus,
          actorId: liveActor.id,
          occurredAt: now,
        },
      });
    }
    const updated = await transaction.trip.update({
      where: { id: tripId },
      data: { status: nextStatus },
    });
    return {
      trip: updated,
      currentTripStopId: current.id,
      autoAlighted,
      noShows: {
        processed: noShows.processed.length,
        promoted: noShows.promoted.length,
      },
    };
  });
}

export async function loadStudentPassRecord(
  studentId: string,
  kind: "RESERVED" | "WALK_IN",
  recordId: string,
  purpose: "RESERVED_BOARDING" | "ALIGHTING",
  now?: Date,
  policy?: ProductPolicy,
) {
  if (kind === "RESERVED") {
    const booking = await prisma.booking.findUnique({
      where: { id: recordId },
      include: { boardingTripStop: true, trip: { select: { status: true } } },
    });
    if (!booking || booking.studentId !== studentId) {
      throw new BoardingPersistenceError("BOOKING_NOT_FOUND");
    }
    if (purpose === "RESERVED_BOARDING") {
      if (booking.status !== "CONFIRMED" || booking.checkedInAt) {
        throw new BoardingPersistenceError("INVALID_STATE");
      }
      if (!now || !policy) throw new BoardingPersistenceError("INVALID_STATE");
      assertBoardable(now, booking.trip.status, booking.boardingTripStop);
    } else if (!booking.checkedInAt || booking.actualAlightedAt) {
      throw new BoardingPersistenceError("INVALID_STATE");
    }
    return { studentId, tripId: booking.tripId, recordId: booking.id };
  }
  const journey = await prisma.walkInJourney.findUnique({
    where: { id: recordId },
  });
  if (!journey || journey.studentId !== studentId) {
    throw new BoardingPersistenceError("JOURNEY_NOT_FOUND");
  }
  if (journey.status !== "BOARDED" || journey.actualAlightedAt) {
    throw new BoardingPersistenceError("INVALID_STATE");
  }
  return { studentId, tripId: journey.tripId, recordId: journey.id };
}

export async function getDriverManifestRecord(
  actor: BoardingActorRecord,
  tripId: string,
  now: Date,
) {
  return prisma.$transaction(async (transaction) => {
    const { actor: operator, trip: selected } = await authorizeOperator(transaction, actor, tripId);
    if (operator.role === "DRIVER" && selected.status === "NOT_STARTED") {
      const duties = await transaction.trip.findMany({ where: { driverId: operator.id, status: { in: ["NOT_STARTED", "BOARDING", "DEPARTED"] } } });
      const duty = resolveDriverOperation({ driverId: operator.id, trips: duties, now, boardingOpenLeadMs: productPolicy.boardingOpenLeadMs });
      if (duty.currentTrip?.id !== tripId) throw new BoardingPersistenceError("DUTY_UNAVAILABLE");
    }
    if (operator.role === "DRIVER" && (selected.status === "ARRIVED" || selected.status === "CANCELLED")) {
      throw new BoardingPersistenceError("DUTY_UNAVAILABLE");
    }
    const trip = await transaction.trip.findUnique({
      where: { id: tripId },
      include: {
        route: { select: { name: true } },
        bus: { select: { plateNumber: true } },
        locationSamples: { orderBy: { recordedAt: "desc" }, take: 1 },
        tripStops: { orderBy: { position: "asc" } },
        bookings: {
          where: { status: { in: ["CONFIRMED", "COMPLETED"] } },
          include: {
            student: { select: { name: true, studentId: true } },
            tripSeat: { select: { seatNumber: true } },
            boardingTripStop: { select: { id: true, stopName: true } },
            dropOffTripStop: { select: { id: true, stopName: true } },
          },
        },
        walkInJourneys: {
          include: {
            student: { select: { name: true, studentId: true } },
            boardingTripStop: { select: { stopName: true } },
            dropOffTripStop: { select: { id: true, stopName: true } },
          },
        },
        walkInIntents: {
          where: { status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null },
          include: {
            student: { select: { name: true, studentId: true } },
            boardingTripStop: { select: { id: true, stopName: true } },
            dropOffTripStop: { select: { id: true, stopName: true } },
          },
          orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!trip) throw new BoardingPersistenceError("TRIP_NOT_FOUND");
    const currentStop = trip.tripStops.find(
      (stop) => stop.actualArrival && !stop.actualDeparture && !stop.passedAt,
    ) ?? null;
    return { trip, currentStop };
  });
}
