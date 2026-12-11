import "server-only";

import type { CreateWalkInIntentInput } from "../contracts/walk-in.schemas";
import { isWalkInIssuanceEligible } from "@/features/boarding/public";
import { deriveJourneySegments } from "@/shared/domain/journey-segments";
import type { ProductPolicy } from "@/shared/config/policies";
import { originRequestsSuspended, originServiceState } from "@/shared/domain/origin-service";
import { findPassengerEntitlementConflict, lockPassengerRecords } from "@/shared/db/passenger-entitlement.server";
import { prisma } from "@/shared/db/prisma.server";

export type WalkInPersistenceFailure =
  | "STUDENT_NOT_FOUND"
  | "TRIP_NOT_FOUND"
  | "INVALID_JOURNEY"
  | "NOT_ELIGIBLE"
  | "RESERVED_BOOKING_EXISTS"
  | "INTENT_NOT_FOUND"
  | "INTENT_NOT_ACTIVE";

export class WalkInPersistenceError extends Error {
  constructor(readonly code: WalkInPersistenceFailure) {
    super(code);
    this.name = "WalkInPersistenceError";
  }
}

export async function createWalkInIntentRecord(
  studentId: string,
  input: CreateWalkInIntentInput,
  now: Date,
  policy: ProductPolicy,
) {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT "id" FROM "Trip" WHERE "id" = ${input.tripId} FOR UPDATE
    `;
    await lockPassengerRecords(transaction, [studentId]);
    const student = await transaction.user.findFirst({
      where: { id: studentId, role: "STUDENT", disabledAt: null },
      select: { id: true },
    });
    if (!student) throw new WalkInPersistenceError("STUDENT_NOT_FOUND");

    const trip = await transaction.trip.findUnique({
      where: { id: input.tripId },
      include: {
        tripStops: { orderBy: { position: "asc" } },
        tripSegments: { orderBy: { position: "asc" } },
      },
    });
    if (!trip || trip.status === "ARRIVED" || trip.status === "CANCELLED") {
      throw new WalkInPersistenceError("TRIP_NOT_FOUND");
    }
    const boarding = trip.tripStops.find(
      (stop) => stop.id === input.boardingTripStopId,
    );
    const dropOff = trip.tripStops.find(
      (stop) => stop.id === input.dropOffTripStopId,
    );
    if (!boarding || !dropOff) {
      throw new WalkInPersistenceError("INVALID_JOURNEY");
    }
    try {
      deriveJourneySegments(boarding, dropOff, trip.tripSegments);
    } catch {
      throw new WalkInPersistenceError("INVALID_JOURNEY");
    }
    if (
      trip.standingCapacity === 0 || originRequestsSuspended(originServiceState(trip, now, policy)) ||
      !isWalkInIssuanceEligible(
        now,
        trip.status,
        boarding,
        policy,
      )
    ) {
      throw new WalkInPersistenceError("NOT_ELIGIBLE");
    }

    const conflict = await findPassengerEntitlementConflict(transaction, studentId, {
      tripId: trip.id, start: boarding.plannedDeparture, end: dropOff.plannedArrival,
    });
    if (conflict) throw new WalkInPersistenceError("RESERVED_BOOKING_EXISTS");

    const openIntents = await transaction.walkInIntent.findMany({
      where: { studentId, tripId: trip.id, status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null },
      orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
    });
    const existing = openIntents.find((intent) =>
      intent.boardingTripStopId === boarding.id && intent.dropOffTripStopId === dropOff.id);
    await transaction.walkInIntent.updateMany({
      where: { id: { in: openIntents.filter(({ id }) => id !== existing?.id).map(({ id }) => id) } },
      data: { status: "CANCELLED", outcomeReason: "JOURNEY_REPLACED" },
    });
    if (existing) return existing;
    await transaction.waitlistEntry.updateMany({
      where: { studentId, tripId: trip.id, status: "WAITING", NOT: {
        boardingTripStopId: boarding.id, dropOffTripStopId: dropOff.id,
      } },
      data: { status: "CANCELLED", outcomeReason: "JOURNEY_REPLACED" },
    });

    return transaction.walkInIntent.create({
      data: {
        studentId,
        tripId: trip.id,
        boardingTripStopId: boarding.id,
        dropOffTripStopId: dropOff.id,
        status: "PENDING",
        issuedAt: now,
        // Stop progress closes admission earlier. This bounded record expiry
        // tolerates operational delay without pretending the pass guarantees it.
        expiresAt: new Date(
          Math.max(boarding.plannedDeparture.getTime(), now.getTime()) + policy.walkInStaleAfterMs,
        ),
      },
    });
  });
}

export async function loadOwnedActiveIntentRecord(
  studentId: string,
  intentId: string,
  now: Date,
) {
  const intent = await prisma.walkInIntent.findUnique({
    where: { id: intentId },
    include: {
      boardingTripStop: true,
      dropOffTripStop: true,
      trip: { include: { route: { select: { name: true } } } },
    },
  });
  if (!intent || intent.studentId !== studentId) {
    throw new WalkInPersistenceError("INTENT_NOT_FOUND");
  }
  if (
    !["PENDING", "REJECTED_FULL"].includes(intent.status) || intent.outcomeReason !== null ||
    (intent.expiresAt <= now && !(intent.boardingTripStop.actualArrival && ["BOARDING", "DEPARTED"].includes(intent.trip.status))) ||
    intent.trip.status === "ARRIVED" ||
    intent.trip.status === "CANCELLED" ||
    intent.boardingTripStop.actualDeparture ||
    intent.boardingTripStop.passedAt
  ) {
    throw new WalkInPersistenceError("INTENT_NOT_ACTIVE");
  }
  return intent;
}

export async function listOwnedWalkInRecords(studentId: string) {
  return prisma.walkInIntent.findMany({
    where: { studentId },
    include: {
      boardingTripStop: true,
      dropOffTripStop: true,
      trip: { include: { route: { select: { name: true } } } },
      journey: true,
    },
    orderBy: { createdAt: "desc" },
  });
}
