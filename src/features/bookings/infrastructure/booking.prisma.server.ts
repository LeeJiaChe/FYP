import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import type {
  CreateReservedBookingInput,
  JoinWaitlistInput,
  JourneySelection,
} from "../contracts/booking.schemas";
import {
  deriveJourneySegments,
  JourneyValidationError,
} from "../domain/journey-segments";
import {
  assertReservationEligibility,
  canPromoteWaitlistEntry,
  canCancelReservedBooking,
  canTransitionReservedBookingToCancelled,
  ReservationPolicyError,
} from "../domain/reservation-policy";
import type { ProductPolicy } from "@/shared/config/policies";
import { lockPassengerRecords, lockTripPassengerRecords, findPassengerEntitlementConflict } from "@/shared/db/passenger-entitlement.server";
import { originServiceState, originRequestsSuspended } from "@/shared/domain/origin-service";
import { reconcileCredit } from "@/shared/db/student-credit.server";
import { prisma } from "@/shared/db/prisma.server";
import { formatMytTime } from "@/shared/time/operational-time";

export type BookingPersistenceFailureCode =
  | "STUDENT_NOT_FOUND"
  | "TRIP_NOT_FOUND"
  | "INVALID_JOURNEY"
  | "NOT_BOOKABLE"
  | "RESTRICTED"
  | "TOO_EARLY"
  | "TOO_LATE"
  | "SEAT_NOT_ON_TRIP"
  | "SEAT_UNAVAILABLE"
  | "ACTIVE_BOOKING_EXISTS"
  | "PLANNED_OVERLAP"
  | "WAITLIST_EXISTS"
  | "SEATS_AVAILABLE"
  | "BOOKING_NOT_FOUND"
  | "BOOKING_NOT_CANCELLABLE"
  | "CANCELLATION_CUTOFF"
  | "ALLOCATION_CONFLICT"
  | "ALLOCATION_INCOMPLETE";

export class BookingPersistenceError extends Error {
  constructor(readonly code: BookingPersistenceFailureCode) {
    super(code);
    this.name = "BookingPersistenceError";
  }
}

type Transaction = Prisma.TransactionClient;

async function lockTrip(transaction: Transaction, tripId: string): Promise<void> {
  const locked = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (locked.length === 0) throw new BookingPersistenceError("TRIP_NOT_FOUND");
}

async function loadJourney(
  transaction: Transaction,
  studentId: string,
  selection: JourneySelection,
  now: Date,
  policy: ProductPolicy,
  enforceEligibility = true,
) {
  const [student, trip] = await Promise.all([
    transaction.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        role: true,
        creditScore: true,
        disabledAt: true,
      },
    }),
    transaction.trip.findUnique({
      where: { id: selection.tripId },
      include: {
        route: { select: { name: true } },
        tripStops: { orderBy: { position: "asc" } },
        tripSegments: { orderBy: { position: "asc" } },
      },
    }),
  ]);
  if (student?.role !== "STUDENT" || student.disabledAt) {
    throw new BookingPersistenceError("STUDENT_NOT_FOUND");
  }
  if (!trip) throw new BookingPersistenceError("TRIP_NOT_FOUND");

  const boarding = trip.tripStops.find(
    (stop) => stop.id === selection.boardingTripStopId,
  );
  const dropOff = trip.tripStops.find(
    (stop) => stop.id === selection.dropOffTripStopId,
  );
  if (!boarding || !dropOff) {
    throw new BookingPersistenceError("INVALID_JOURNEY");
  }

  try {
    const segments = deriveJourneySegments(boarding, dropOff, trip.tripSegments);
    const serviceRequestsSuspended = originRequestsSuspended(originServiceState(trip, now, policy));
    const boardingStartedAt = boarding.boardingStartedAt ?? (trip.status === "NOT_STARTED" ? null : boarding.actualArrival);
    const result = { student, trip, boarding, dropOff, segments, boardingStartedAt, serviceRequestsSuspended };
    if (!enforceEligibility) return result;
    assertReservationEligibility(
      {
        tripStatus: trip.status,
        boardingPlannedDeparture: boarding.plannedDeparture,
        boardingActualArrival: boardingStartedAt,
        boardingActualDeparture: boarding.actualDeparture,
        boardingPassedAt: boarding.passedAt,
        studentCredit: student.creditScore,
        serviceRequestsSuspended,
        now,
      },
      policy,
    );
    return result;
  } catch (error) {
    if (error instanceof JourneyValidationError) {
      throw new BookingPersistenceError("INVALID_JOURNEY");
    }
    if (error instanceof ReservationPolicyError) {
      throw new BookingPersistenceError(error.code);
    }
    throw error;
  }
}

async function availableTripSeats(
  transaction: Transaction,
  tripId: string,
  tripSegmentIds: readonly string[],
) {
  return transaction.tripSeat.findMany({
    where: {
      tripId,
      reservedSeatSegments: {
        none: { tripSegmentId: { in: [...tripSegmentIds] } },
      },
    },
    select: { id: true, seatNumber: true },
    orderBy: { seatNumber: "asc" },
  });
}

async function createConfirmedBooking(
  transaction: Transaction,
  input: {
    studentId: string;
    tripId: string;
    tripSeatId: string;
    boardingTripStopId: string;
    dropOffTripStopId: string;
    tripSegmentIds: readonly string[];
    routeName: string;
    boardingDeparture: Date;
    createConfirmationNotification?: boolean;
  },
) {
  const booking = await transaction.booking.create({
    data: {
      studentId: input.studentId,
      tripId: input.tripId,
      tripSeatId: input.tripSeatId,
      boardingTripStopId: input.boardingTripStopId,
      dropOffTripStopId: input.dropOffTripStopId,
      status: "CONFIRMED",
    },
    include: { tripSeat: { select: { seatNumber: true } } },
  });
  const allocation = await transaction.reservedSeatSegment.createMany({
    data: input.tripSegmentIds.map((tripSegmentId) => ({
      id: randomUUID(),
      bookingId: booking.id,
      tripId: input.tripId,
      tripSeatId: input.tripSeatId,
      tripSegmentId,
    })),
  });
  if (allocation.count !== input.tripSegmentIds.length) {
    throw new BookingPersistenceError("ALLOCATION_INCOMPLETE");
  }
  if (input.createConfirmationNotification !== false) {
    await transaction.notification.create({
      data: {
        userId: input.studentId,
        type: "BOOKING_CONFIRMED",
        message: `Seat ${booking.tripSeat.seatNumber} confirmed for ${input.routeName} from ${formatMytTime(input.boardingDeparture)} MYT`,
        contextPath: "/student?view=journeys",
      },
    });
  }
  return booking;
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

export async function findJourneyAvailabilityRecord(
  studentId: string,
  selection: JourneySelection,
  now: Date,
  policy: ProductPolicy,
) {
  await prisma.$transaction((transaction) => reconcileCredit(transaction, studentId, now, policy));
  return prisma.$transaction(async (transaction) => {
    const journey = await loadJourney(
      transaction,
      studentId,
      selection,
      now,
      policy,
      false,
    );
    const seatMap = await transaction.tripSeat.findMany({
      where: { tripId: selection.tripId },
      select: {
        id: true,
        seatNumber: true,
        reservedSeatSegments: {
          where: { tripSegmentId: { in: journey.segments.map((segment) => segment.id) } },
          select: { tripSegmentId: true },
          take: 1,
        },
      },
      orderBy: { seatNumber: "asc" },
    });
    return {
      tripId: selection.tripId,
      tripStatus: journey.trip.status,
      studentCredit: journey.student.creditScore,
      serviceRequestsSuspended: journey.serviceRequestsSuspended,
      boardingStartedAt: journey.boardingStartedAt,
      standingCapacity: journey.trip.standingCapacity,
      boardingTripStop: journey.boarding,
      dropOffTripStop: journey.dropOff,
      seatMap: seatMap.map(({ id, seatNumber, reservedSeatSegments }) => ({
        id,
        seatNumber,
        status: reservedSeatSegments.length ? "RESERVED" as const : "AVAILABLE" as const,
      })),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function createReservedBookingRecord(
  studentId: string,
  input: CreateReservedBookingInput,
  now: Date,
  policy: ProductPolicy,
) {
  try {
    return await prisma.$transaction(async (transaction) => {
      await lockTrip(transaction, input.tripId);
      await lockPassengerRecords(transaction, [studentId]);
      await reconcileCredit(transaction, studentId, now, policy);
      const journey = await loadJourney(
        transaction,
        studentId,
        input,
        now,
        policy,
      );
      const conflict = await findPassengerEntitlementConflict(transaction, studentId, {
        tripId: input.tripId, start: journey.boarding.plannedDeparture, end: journey.dropOff.plannedArrival,
      });
      if (conflict === "SAME_TRIP") throw new BookingPersistenceError("ACTIVE_BOOKING_EXISTS");
      if (conflict === "PLANNED_OVERLAP") throw new BookingPersistenceError("PLANNED_OVERLAP");

      const freeSeats = await availableTripSeats(transaction, input.tripId, journey.segments.map(({ id }) => id));
      const selectedSeat = input.tripSeatId
        ? freeSeats.find(({ id }) => id === input.tripSeatId)
        : freeSeats[0];
      if (!selectedSeat) {
        if (input.tripSeatId && !await transaction.tripSeat.findFirst({ where: { id: input.tripSeatId, tripId: input.tripId }, select: { id: true } })) {
          throw new BookingPersistenceError("SEAT_NOT_ON_TRIP");
        }
        throw new BookingPersistenceError("SEAT_UNAVAILABLE");
      }

      const booking = await createConfirmedBooking(transaction, {
        studentId,
        tripId: input.tripId,
        tripSeatId: selectedSeat.id,
        boardingTripStopId: input.boardingTripStopId,
        dropOffTripStopId: input.dropOffTripStopId,
        tripSegmentIds: journey.segments.map((segment) => segment.id),
        routeName: journey.trip.route.name,
        boardingDeparture: journey.boarding.plannedDeparture,
      });
      await closeUnusedRequests(transaction, input.tripId, studentId);
      return booking;
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new BookingPersistenceError("ALLOCATION_CONFLICT");
    }
    throw error;
  }
}

export async function joinWaitlistRecord(
  studentId: string,
  input: JoinWaitlistInput,
  now: Date,
  policy: ProductPolicy,
) {
  try {
    return await prisma.$transaction(async (transaction) => {
      await lockTrip(transaction, input.tripId);
      await lockPassengerRecords(transaction, [studentId]);
      await reconcileCredit(transaction, studentId, now, policy);
      const journey = await loadJourney(
        transaction,
        studentId,
        input,
        now,
        policy,
      );
      const conflict = await findPassengerEntitlementConflict(transaction, studentId, {
        tripId: input.tripId, start: journey.boarding.plannedDeparture, end: journey.dropOff.plannedArrival,
      });
      if (conflict === "SAME_TRIP") throw new BookingPersistenceError("ACTIVE_BOOKING_EXISTS");
      if (conflict === "PLANNED_OVERLAP") throw new BookingPersistenceError("PLANNED_OVERLAP");
      const existing = await transaction.waitlistEntry.findFirst({
        where: {
          studentId,
          tripId: input.tripId,
          status: "WAITING",
        },
        select: { id: true },
      });
      if (existing) throw new BookingPersistenceError("WAITLIST_EXISTS");
      const seats = await availableTripSeats(
        transaction,
        input.tripId,
        journey.segments.map((segment) => segment.id),
      );
      if (seats.length > 0) throw new BookingPersistenceError("SEATS_AVAILABLE");

      return transaction.waitlistEntry.create({
        data: {
          studentId,
          tripId: input.tripId,
          boardingTripStopId: input.boardingTripStopId,
          dropOffTripStopId: input.dropOffTripStopId,
          queuedAt: now,
          status: "WAITING",
        },
      });
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new BookingPersistenceError("WAITLIST_EXISTS");
    }
    throw error;
  }
}

async function closeUnusedRequests(transaction: Transaction, tripId: string, studentId: string) {
  await transaction.waitlistEntry.updateMany({
    where: { tripId, studentId, status: "WAITING" },
    data: { status: "CANCELLED", outcomeReason: "ENTITLEMENT_CONFIRMED" },
  });
  await transaction.walkInIntent.updateMany({
    where: { tripId, studentId, status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null },
    data: { status: "CANCELLED", outcomeReason: "RESERVATION_CONFIRMED" },
  });
}

export async function promoteCompatibleWaitlistInTransaction(
  transaction: Transaction,
  tripId: string,
  now: Date,
  policy: ProductPolicy,
) {
  await lockTripPassengerRecords(transaction, tripId);
  const entries = await transaction.waitlistEntry.findMany({
    where: { tripId, status: "WAITING" },
    orderBy: [{ queuedAt: "asc" }, { id: "asc" }],
  });
  const promoted: Array<{ entryId: string; bookingId: string; studentId: string }> = [];

  for (const entry of entries) {
    try {
      await reconcileCredit(transaction, entry.studentId, now, policy);
      const [student, trip] = await Promise.all([
        transaction.user.findUnique({
          where: { id: entry.studentId },
          select: { id: true, role: true, creditScore: true, disabledAt: true },
        }),
        transaction.trip.findUnique({
          where: { id: tripId },
          include: {
            route: { select: { name: true } },
            tripStops: { orderBy: { position: "asc" } },
            tripSegments: { orderBy: { position: "asc" } },
          },
        }),
      ]);
      if (student?.role !== "STUDENT" || student.disabledAt || !trip) continue;
      const boarding = trip.tripStops.find(
        (stop) => stop.id === entry.boardingTripStopId,
      );
      const dropOff = trip.tripStops.find(
        (stop) => stop.id === entry.dropOffTripStopId,
      );
      if (
        !boarding ||
        !dropOff ||
        !canPromoteWaitlistEntry(
          {
            tripStatus: trip.status,
            boardingActualArrival: boarding.boardingStartedAt ?? (trip.status === "NOT_STARTED" ? null : boarding.actualArrival),
            boardingActualDeparture: boarding.actualDeparture,
            boardingPassedAt: boarding.passedAt,
            studentCredit: student.creditScore,
            serviceRequestsSuspended: originRequestsSuspended(originServiceState(trip, now, policy)),
          },
          policy,
        )
      ) {
        continue;
      }
      const segments = deriveJourneySegments(
        boarding,
        dropOff,
        trip.tripSegments,
      );
      const journey = { trip, boarding, dropOff, segments };
      if (await findPassengerEntitlementConflict(transaction, entry.studentId, {
        tripId, start: boarding.plannedDeparture, end: dropOff.plannedArrival,
      })) continue;
      const [seat] = await availableTripSeats(
        transaction,
        tripId,
        journey.segments.map((segment) => segment.id),
      );
      if (!seat) continue;

      const booking = await createConfirmedBooking(transaction, {
        studentId: entry.studentId,
        tripId,
        tripSeatId: seat.id,
        boardingTripStopId: entry.boardingTripStopId,
        dropOffTripStopId: entry.dropOffTripStopId,
        tripSegmentIds: journey.segments.map((segment) => segment.id),
        routeName: journey.trip.route.name,
        boardingDeparture: journey.boarding.plannedDeparture,
        createConfirmationNotification: false,
      });
      await transaction.waitlistEntry.update({
        where: { id: entry.id },
        data: { status: "PROMOTED", promotedBookingId: booking.id, promotedAt: now },
      });
      await closeUnusedRequests(transaction, tripId, entry.studentId);
      await transaction.notification.create({
        data: {
          userId: entry.studentId,
          type: "WAITLIST_PROMOTED",
          message: `Your ${journey.boarding.stopName} to ${journey.dropOff.stopName} waitlist request has been promoted to Seat ${seat.seatNumber}.`,
          contextPath: "/student?view=journeys",
        },
      });
      promoted.push({
        entryId: entry.id,
        bookingId: booking.id,
        studentId: entry.studentId,
      });
    } catch (error) {
      if (error instanceof BookingPersistenceError) continue;
      throw error;
    }
  }
  return promoted;
}

export async function cancelReservedBookingRecord(
  studentId: string,
  bookingId: string,
  now: Date,
  policy: ProductPolicy,
) {
  return prisma.$transaction(async (transaction) => {
    const initial = await transaction.booking.findUnique({
      where: { id: bookingId },
      select: { tripId: true },
    });
    if (!initial) throw new BookingPersistenceError("BOOKING_NOT_FOUND");
    await lockTrip(transaction, initial.tripId);
    await lockTripPassengerRecords(transaction, initial.tripId);
    const booking = await transaction.booking.findUnique({
      where: { id: bookingId },
      include: { boardingTripStop: true, trip: { select: { status: true } } },
    });
    if (!booking || booking.studentId !== studentId) {
      throw new BookingPersistenceError("BOOKING_NOT_FOUND");
    }
    if (!canTransitionReservedBookingToCancelled(booking.status)) {
      throw new BookingPersistenceError("BOOKING_NOT_CANCELLABLE");
    }
    if (!canCancelReservedBooking({
      bookingStatus: booking.status,
      checkedInAt: booking.checkedInAt,
      boardingActualArrival: booking.boardingTripStop.boardingStartedAt ?? (booking.trip.status === "NOT_STARTED" ? null : booking.boardingTripStop.actualArrival),
      boardingActualDeparture: booking.boardingTripStop.actualDeparture,
      boardingPassedAt: booking.boardingTripStop.passedAt,
    })) {
      throw new BookingPersistenceError("CANCELLATION_CUTOFF");
    }

    await transaction.reservedSeatSegment.deleteMany({ where: { bookingId } });
    await transaction.booking.update({
      where: { id: bookingId },
      data: { status: "CANCELLED", outcomeReason: "PASSENGER_CANCELLED" },
    });
    await transaction.notification.create({
      data: {
        userId: studentId,
        type: "CANCELLED",
        message: "Your reserved journey has been cancelled.",
        contextPath: "/student?view=journeys",
      },
    });
    const promoted = await promoteCompatibleWaitlistInTransaction(
      transaction,
      booking.tripId,
      now,
      policy,
    );
    return { tripId: booking.tripId, bookingId, promoted };
  });
}

export async function cancelWaitlistEntryRecord(
  studentId: string,
  entryId: string,
) {
  return prisma.$transaction(async (transaction) => {
    const entry = await transaction.waitlistEntry.findFirst({
      where: { id: entryId, studentId },
      select: { tripId: true },
    });
    if (!entry) throw new BookingPersistenceError("BOOKING_NOT_FOUND");
    await lockTrip(transaction, entry.tripId);
    const updated = await transaction.waitlistEntry.updateMany({
      where: { id: entryId, studentId, status: "WAITING" },
      data: { status: "CANCELLED", outcomeReason: "PASSENGER_CANCELLED" },
    });
    if (updated.count !== 1) throw new BookingPersistenceError("BOOKING_NOT_FOUND");
    return entry.tripId;
  });
}

export async function listStudentReservationRecords(studentId: string) {
  const [bookings, waitlist, positions] = await prisma.$transaction([
    prisma.booking.findMany({
      where: { studentId },
      include: {
        tripSeat: { select: { seatNumber: true } },
        boardingTripStop: true,
        dropOffTripStop: true,
        trip: {
          include: {
            route: { select: { name: true } },
            bus: { select: { plateNumber: true } },
            driver: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.waitlistEntry.findMany({
      where: { studentId },
      include: {
        boardingTripStop: true,
        dropOffTripStop: true,
        trip: { include: { route: { select: { name: true } } } },
      },
      orderBy: [{ queuedAt: "asc" }, { id: "asc" }],
    }),
    prisma.$queryRaw<Array<{ id: string; position: number }>>`
      SELECT own."id", (
        SELECT COUNT(*)::int + 1
        FROM "WaitlistEntry" earlier
        WHERE earlier."tripId" = own."tripId"
          AND earlier."status" = 'WAITING'
          AND (earlier."queuedAt", earlier."id") < (own."queuedAt", own."id")
      ) AS position
      FROM "WaitlistEntry" own
      WHERE own."studentId" = ${studentId} AND own."status" = 'WAITING'
    `,
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const positionById = new Map(positions.map(({ id, position }) => [id, position]));
  return {
    bookings,
    waitlist: waitlist.map((entry) => ({
      ...entry,
      queuePosition: positionById.get(entry.id) ?? null,
    })),
  };
}
