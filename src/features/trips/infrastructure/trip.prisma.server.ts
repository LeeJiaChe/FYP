import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import { buildTripSnapshot } from "../domain/build-trip-snapshot";
import type {
  CreateServiceBlockInput,
  ListTripsQuery,
  ScheduleTripInput,
  UpdateScheduledTripInput,
} from "../contracts/trip.schemas";
import { canEditSchedule, isSameServiceDate } from "../domain/scheduling-policy";
import { lockScheduleKey } from "@/shared/db/schedule-lock.server";
import { notifyTripChange } from "@/shared/db/trip-change-notices.server";
import { prisma } from "@/shared/db/prisma.server";
import { mytServiceDayBounds } from "@/shared/time/operational-time";

export type TripPersistenceFailureCode =
  | "ROUTE_NOT_ACTIVE"
  | "BUS_NOT_ACTIVE"
  | "DRIVER_NOT_VALID"
  | "BUS_SCHEDULE_CONFLICT"
  | "DRIVER_SCHEDULE_CONFLICT"
  | "SERVICE_BLOCK_NOT_FOUND"
  | "SERVICE_BLOCK_BUS_MISMATCH"
  | "SERVICE_BLOCK_DATE_MISMATCH"
  | "INVENTORY_COUNT_MISMATCH"
  | "TRIP_NOT_FOUND"
  | "TRIP_NOT_CANCELLABLE"
  | "REPLACEMENT_NOT_COMPATIBLE"
  | "TRIP_NOT_EDITABLE"
  | "ACTOR_FORBIDDEN";

export class TripPersistenceError extends Error {
  constructor(readonly code: TripPersistenceFailureCode) {
    super(code);
    this.name = "TripPersistenceError";
  }
}

async function lockCreationResources(
  transaction: Prisma.TransactionClient,
  inputs: readonly ScheduleTripInput[],
) {
  // Every creation path acquires the complete batch in Route → Bus → Block → Driver order.
  const sortedKeys = [
    inputs.map(({ routeId }) => `route:${routeId}`).sort(),
    inputs.map(({ busId }) => `bus:${busId}`).sort(),
    inputs.flatMap(({ blockId }) => blockId ? [`block:${blockId}`] : []).sort(),
    inputs.flatMap(({ driverId }) => driverId ? [`driver:${driverId}`] : []).sort(),
  ].flat();
  for (const key of new Set(sortedKeys)) await lockScheduleKey(transaction, key);
}

export interface CancelTripTransactionInput {
  readonly tripId: string;
  readonly actorId: string;
  readonly reason: string;
  readonly now: Date;
  readonly allowedStatuses?: readonly ("NOT_STARTED" | "BOARDING" | "DEPARTED")[];
}

export async function cancelTripInTransaction(
  transaction: Prisma.TransactionClient,
  input: CancelTripTransactionInput,
) {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${input.tripId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new TripPersistenceError("TRIP_NOT_FOUND");
  const trip = await transaction.trip.findUniqueOrThrow({
    where: { id: input.tripId },
    include: {
      bookings: {
        where: { status: "CONFIRMED" },
        select: { id: true, studentId: true, checkedInAt: true },
      },
      walkInJourneys: { where: { status: "BOARDED" }, select: { id: true, studentId: true } },
      waitlistEntries: {
        where: { status: "WAITING" },
        select: { studentId: true },
      },
      walkInIntents: {
        where: { status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null },
        select: { id: true, studentId: true },
      },
    },
  });
  const actor = await transaction.user.findUnique({
    where: { id: input.actorId },
    select: { role: true },
  });
  if (actor?.role !== "ADMIN") {
    throw new TripPersistenceError("ACTOR_FORBIDDEN");
  }
  if (trip.status === "CANCELLED") {
    return { trip, alreadyCancelled: true, affectedStudents: 0 };
  }
  if (
    trip.status === "ARRIVED" ||
    (input.allowedStatuses && !input.allowedStatuses.includes(trip.status as "NOT_STARTED" | "BOARDING" | "DEPARTED"))
  ) {
    throw new TripPersistenceError("TRIP_NOT_CANCELLABLE");
  }

  const reason = input.reason.trim();
  if (!reason) throw new TripPersistenceError("TRIP_NOT_CANCELLABLE");
  const interrupted = trip.bookings.some(({ checkedInAt }) => checkedInAt !== null) ||
    trip.walkInJourneys.length > 0 || Boolean(await transaction.booking.findFirst({ where: { tripId: trip.id, status: "COMPLETED" }, select: { id: true } })) ||
    Boolean(await transaction.walkInJourney.findFirst({ where: { tripId: trip.id, status: "COMPLETED" }, select: { id: true } }));
  const outcomeReason = interrupted ? "SERVICE_INTERRUPTED" : "SERVICE_CANCELLED";
  const studentIds = [
    ...trip.bookings.map((record) => record.studentId),
    ...trip.waitlistEntries.map((record) => record.studentId),
    ...trip.walkInIntents.map((record) => record.studentId),
    ...trip.walkInJourneys.map((record) => record.studentId),
  ].filter((value, index, values) => values.indexOf(value) === index);

  await transaction.reservedSeatSegment.deleteMany({ where: { bookingId: { in: trip.bookings.map(({ id }) => id) } } });
  await transaction.booking.updateMany({
    where: { tripId: trip.id, status: "CONFIRMED", checkedInAt: null },
    data: { status: "CANCELLED", outcomeReason },
  });
  await transaction.booking.updateMany({
    where: { tripId: trip.id, status: "CONFIRMED", checkedInAt: { not: null } },
    data: { status: "INTERRUPTED", outcomeReason },
  });
  await transaction.standingSegmentClaim.deleteMany({ where: { walkInJourneyId: { in: trip.walkInJourneys.map(({ id }) => id) } } });
  await transaction.walkInJourney.updateMany({
    where: { tripId: trip.id, status: "BOARDED" },
    data: { status: "INTERRUPTED", outcomeReason },
  });
  await transaction.waitlistEntry.updateMany({
    where: { tripId: trip.id, status: "WAITING" },
    data: { status: "CANCELLED", outcomeReason },
  });
  await transaction.walkInIntent.updateMany({
    where: { id: { in: trip.walkInIntents.map(({ id }) => id) } },
    data: { status: "CANCELLED", outcomeReason },
  });
  await transaction.tripStatusHistory.create({
    data: {
      tripId: trip.id,
      fromStatus: trip.status,
      toStatus: "CANCELLED",
      actorId: input.actorId,
      reason,
      occurredAt: input.now,
    },
  });
  const updated = await transaction.trip.update({
    where: { id: trip.id },
    data: { status: "CANCELLED", delayReason: reason, interruptedAt: interrupted ? input.now : null },
  });
  if (studentIds.length > 0) {
    await transaction.notification.createMany({
      data: studentIds.map((userId) => ({
        userId,
        type: "CANCELLED" as const,
        message: `${interrupted ? "Service interrupted" : "Trip cancelled"}: ${reason}`,
        contextPath: "/student?view=journeys",
        deduplicationKey: `trip-cancelled:${trip.id}:${userId}`,
      })),
      skipDuplicates: true,
    });
  }
  return { trip: updated, alreadyCancelled: false, affectedStudents: studentIds.length };
}

export async function cancelTripRecord(input: CancelTripTransactionInput) {
  return prisma.$transaction((transaction) => cancelTripInTransaction(transaction, input));
}

async function resequenceBlockTrips(
  transaction: Prisma.TransactionClient,
  blockId: string,
) {
  const blockTrips = await transaction.trip.findMany({
    where: { blockId },
    orderBy: [{ departureTime: "asc" }, { id: "asc" }],
    select: { id: true, blockSequence: true },
  });
  if (blockTrips.length === 0) return;

  for (let i = 0; i < blockTrips.length; i++) {
    await transaction.trip.update({
      where: { id: blockTrips[i]!.id },
      data: { blockSequence: 10000 + i + 1 },
    });
  }

  for (let i = 0; i < blockTrips.length; i++) {
    await transaction.trip.update({
      where: { id: blockTrips[i]!.id },
      data: { blockSequence: i + 1 },
    });
  }
}

export async function updateScheduledTripRecord(
  tripId: string,
  input: UpdateScheduledTripInput,
  now: Date,
  actorId?: string,
) {
  return prisma.$transaction(async (transaction) => {
    // Acquire both Bus locks in the same order as bulk scheduling.
    const resources = await transaction.trip.findUnique({
      where: { id: tripId },
      select: { busId: true, blockId: true },
    });
    if (!resources) throw new TripPersistenceError("TRIP_NOT_FOUND");
    const busId = input.busId ?? resources.busId;
    for (const id of [...new Set([resources.busId, busId])].sort()) {
      await lockScheduleKey(transaction, `bus:${id}`);
    }
    if (resources.blockId) await lockScheduleKey(transaction, `block:${resources.blockId}`);
    const currentAssignment = await transaction.trip.findUnique({
      where: { id: tripId },
      select: { driverId: true },
    });
    const driverId = input.driverId === undefined ? currentAssignment?.driverId ?? null : input.driverId;
    if (driverId) await lockScheduleKey(transaction, `driver:${driverId}`);

    // Passenger and progress writers hold this same row lock. Count passengers
    // and read operational state only after all competing writers finish.
    await transaction.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
    const trip = await transaction.trip.findUnique({
      where: { id: tripId },
      include: {
        block: { select: { id: true, serviceDate: true } },
        tripStops: { orderBy: { position: "asc" } },
        _count: {
          select: {
            bookings: true,
            waitlistEntries: true,
            walkInIntents: true,
            walkInJourneys: true,
          },
        },
      },
    });
    if (!trip) throw new TripPersistenceError("TRIP_NOT_FOUND");
    const assignmentChanged = trip.driverId !== driverId || trip.busId !== busId;
    const isReplacement = trip.busId !== busId;
    const hasHistory = !canEditSchedule(trip.status, trip._count);
    if (trip.busId !== resources.busId || trip.status !== "NOT_STARTED" || trip.tripStops.some(({ boardingStartedAt }) => boardingStartedAt)) {
      throw new TripPersistenceError("TRIP_NOT_EDITABLE");
    }
    if ((hasHistory && input.departureTime) || ((hasHistory || isReplacement) && assignmentChanged && (!actorId || !input.reason))) {
      throw new TripPersistenceError("TRIP_NOT_EDITABLE");
    }
    const departureTime = input.departureTime ? new Date(input.departureTime) : trip.departureTime;
    if (input.departureTime && departureTime <= now) throw new TripPersistenceError("TRIP_NOT_EDITABLE");
    if (isReplacement) {
      const bus = await transaction.bus.findUnique({ where: { id: busId } });
      if (bus?.status !== "ACTIVE" || bus.deletedAt || bus.seatedCapacity < trip.seatedCapacity || bus.standingCapacity < trip.standingCapacity) {
        throw new TripPersistenceError("REPLACEMENT_NOT_COMPATIBLE");
      }
    }
    if (
      input.departureTime &&
      trip.blockId &&
      trip.block &&
      !isSameServiceDate(trip.block.serviceDate, departureTime)
    ) {
      throw new TripPersistenceError("SERVICE_BLOCK_DATE_MISMATCH");
    }

    if (driverId) {
      const driver = await transaction.user.findUnique({
        where: { id: driverId },
        select: { role: true },
      });
      if (driver?.role !== "DRIVER") throw new TripPersistenceError("DRIVER_NOT_VALID");
    }
    const durationMs = trip.estimatedArrivalTime.getTime() - trip.departureTime.getTime();
    const estimatedArrivalTime = new Date(departureTime.getTime() + durationMs);
    const overlapWhere = {
      id: { not: trip.id },
      status: { not: "CANCELLED" as const },
      departureTime: { lt: estimatedArrivalTime },
      estimatedArrivalTime: { gt: departureTime },
    };
    if (await transaction.trip.findFirst({ where: { ...overlapWhere, busId }, select: { id: true } })) {
      throw new TripPersistenceError("BUS_SCHEDULE_CONFLICT");
    }
    if (driverId && await transaction.trip.findFirst({ where: { ...overlapWhere, driverId }, select: { id: true } })) {
      throw new TripPersistenceError("DRIVER_SCHEDULE_CONFLICT");
    }

    const shiftMs = departureTime.getTime() - trip.departureTime.getTime();
    for (const stop of shiftMs ? trip.tripStops : []) {
      await transaction.tripStop.update({
        where: { id: stop.id },
        data: {
          plannedArrival: new Date(stop.plannedArrival.getTime() + shiftMs),
          plannedDeparture: new Date(stop.plannedDeparture.getTime() + shiftMs),
          boardingDeadline: new Date(stop.boardingDeadline.getTime() + shiftMs),
        },
      });
    }
    const updatedTrip = await transaction.trip.update({
      where: { id: trip.id },
      data: {
        departureTime,
        estimatedArrivalTime,
        boardingDeadline: new Date(trip.boardingDeadline.getTime() + shiftMs),
        driverId,
        busId,
        ...(isReplacement ? { blockId: null, blockSequence: null } : {}),
      },
    });
    if (assignmentChanged && actorId) {
      await transaction.tripStatusHistory.create({ data: {
        tripId, fromStatus: trip.status, toStatus: trip.status, actorId, occurredAt: now, operationalAction: "ASSIGNMENT_CHANGED",
        reason: `Assignment changed from Bus ${trip.busId}, Driver ${trip.driverId ?? "unassigned"} to Bus ${busId}, Driver ${driverId ?? "unassigned"}. ${input.reason ?? "Schedule update"}`,
      } });
    }

    if (assignmentChanged) await notifyTripChange(transaction, tripId, "A bus or driver assignment changed for your shuttle. Your journey and assigned seat remain the same.");
    if (trip.blockId && (input.departureTime || isReplacement)) {
      await resequenceBlockTrips(transaction, trip.blockId);
    }

    return updatedTrip;
  });
}

async function createScheduledTripInTransaction(
  transaction: Prisma.TransactionClient,
  input: ScheduleTripInput,
  boardingCloseGraceMs: number,
) {
    const route = await transaction.route.findFirst({
      where: { id: input.routeId, deletedAt: null },
      include: {
        routeStops: {
          orderBy: { position: "asc" },
          include: { stop: true },
        },
      },
    });
    if (!route || route.routeStops.some((routeStop) => routeStop.stop.deletedAt)) {
      throw new TripPersistenceError("ROUTE_NOT_ACTIVE");
    }

    const bus = await transaction.bus.findFirst({
      where: { id: input.busId, deletedAt: null, status: "ACTIVE" },
    });
    if (!bus) throw new TripPersistenceError("BUS_NOT_ACTIVE");

    const block = input.blockId
      ? await transaction.serviceBlock.findUnique({
          where: { id: input.blockId },
          select: { id: true, busId: true, serviceDate: true },
        })
      : null;
    if (input.blockId && !block) {
      throw new TripPersistenceError("SERVICE_BLOCK_NOT_FOUND");
    }
    if (block && block.busId !== input.busId) {
      throw new TripPersistenceError("SERVICE_BLOCK_BUS_MISMATCH");
    }

    const departureTime = new Date(input.departureTime);
    if (block && !isSameServiceDate(block.serviceDate, departureTime)) {
      throw new TripPersistenceError("SERVICE_BLOCK_DATE_MISMATCH");
    }

    if (input.driverId) {
      const driver = await transaction.user.findUnique({
        where: { id: input.driverId },
        select: { role: true },
      });
      if (driver?.role !== "DRIVER") {
        throw new TripPersistenceError("DRIVER_NOT_VALID");
      }
    }

    const snapshot = buildTripSnapshot({
      originDeparture: departureTime,
      boardingCloseGraceMs,
      seatedCapacity: bus.seatedCapacity,
      standingCapacity: bus.standingCapacity,
      routeStops: route.routeStops.map((routeStop) => ({
        stopId: routeStop.stopId,
        position: routeStop.position,
        stopCode: routeStop.stop.code,
        stopName: routeStop.stop.name,
        latitude: routeStop.stop.latitude.toNumber(),
        longitude: routeStop.stop.longitude.toNumber(),
        travelDurationToNextMinutes:
          routeStop.travelDurationToNextMinutes,
      })),
    });

    const overlapWhere = {
      status: { not: "CANCELLED" as const },
      departureTime: { lt: snapshot.estimatedArrivalTime },
      estimatedArrivalTime: { gt: departureTime },
    };
    const busConflict = await transaction.trip.findFirst({
      where: { ...overlapWhere, busId: input.busId },
      select: { id: true },
    });
    if (busConflict) {
      throw new TripPersistenceError("BUS_SCHEDULE_CONFLICT");
    }
    if (input.driverId) {
      const driverConflict = await transaction.trip.findFirst({
        where: { ...overlapWhere, driverId: input.driverId },
        select: { id: true },
      });
      if (driverConflict) {
        throw new TripPersistenceError("DRIVER_SCHEDULE_CONFLICT");
      }
    }

    const trip = await transaction.trip.create({
      data: {
        routeId: input.routeId,
        busId: input.busId,
        driverId: input.driverId ?? null,
        blockId: block?.id ?? null,
        blockSequence: block ? 9999 : null,
        departureTime,
        estimatedArrivalTime: snapshot.estimatedArrivalTime,
        boardingDeadline: snapshot.stops[0]!.boardingDeadline,
        seatedCapacity: snapshot.seatedCapacity,
        standingCapacity: snapshot.standingCapacity,
        status: "NOT_STARTED",
      },
    });

    const tripStops = snapshot.stops.map((stop) => ({
      id: randomUUID(),
      tripId: trip.id,
      stopId: stop.stopId,
      position: stop.position,
      stopCode: stop.stopCode,
      stopName: stop.stopName,
      latitude: stop.latitude,
      longitude: stop.longitude,
      plannedArrival: stop.plannedArrival,
      plannedDeparture: stop.plannedDeparture,
      boardingDeadline: stop.boardingDeadline,
    }));
    const stopInsert = await transaction.tripStop.createMany({ data: tripStops });

    const segmentInsert = await transaction.tripSegment.createMany({
      data: snapshot.segmentPositions.map((position) => ({
        id: randomUUID(),
        tripId: trip.id,
        position,
        fromTripStopId: tripStops[position]!.id,
        toTripStopId: tripStops[position + 1]!.id,
      })),
    });

    const tripSeats = snapshot.seatNumbers.map((seatNumber) => ({
      id: randomUUID(),
      tripId: trip.id,
      seatNumber,
    }));
    const tripSeatInsert = await transaction.tripSeat.createMany({
      data: tripSeats,
    });
    if (
      stopInsert.count !== snapshot.stops.length ||
      segmentInsert.count !== snapshot.stops.length - 1 ||
      tripSeatInsert.count !== snapshot.seatedCapacity
    ) {
      throw new TripPersistenceError("INVENTORY_COUNT_MISMATCH");
    }

    if (block) {
      await resequenceBlockTrips(transaction, block.id);
    }

    return transaction.trip.findUniqueOrThrow({
      where: { id: trip.id },
      include: {
        route: { include: { line: true } },
        bus: true,
        driver: { select: { id: true, name: true, email: true } },
        block: { select: { id: true, code: true, serviceDate: true } },
        tripStops: { orderBy: { position: "asc" } },
        tripSegments: { orderBy: { position: "asc" } },
        tripSeats: { orderBy: { seatNumber: "asc" } },
      },
    });
}

export async function createScheduledTripRecord(
  input: ScheduleTripInput,
  boardingCloseGraceMs: number,
) {
  return prisma.$transaction(async (transaction) => {
    await lockCreationResources(transaction, [input]);
    return createScheduledTripInTransaction(transaction, input, boardingCloseGraceMs);
  });
}

export async function createBulkScheduledTripRecords(
  inputs: readonly ScheduleTripInput[],
  boardingCloseGraceMs: number,
) {
  return prisma.$transaction(async (transaction) => {
    await lockCreationResources(transaction, inputs);
    const trips = [];
    for (const input of inputs) {
      trips.push(
        await createScheduledTripInTransaction(
          transaction,
          input,
          boardingCloseGraceMs,
        ),
      );
    }
    return trips;
  });
}

export async function loadBulkScheduleContext(input: {
  readonly routeId: string;
  readonly busIds: readonly string[];
  readonly driverIds: readonly string[];
  readonly blockId?: string;
  readonly from: Date;
  readonly to: Date;
}) {
  const [route, buses, drivers, block, existingTrips] = await Promise.all([
    prisma.route.findFirst({
      where: { id: input.routeId, deletedAt: null },
      include: {
        line: true,
        routeStops: {
          orderBy: { position: "asc" },
          include: { stop: true },
        },
      },
    }),
    prisma.bus.findMany({
      where: { id: { in: [...input.busIds] }, deletedAt: null, status: "ACTIVE" },
      select: { id: true, plateNumber: true },
    }),
    prisma.user.findMany({
      where: { id: { in: [...input.driverIds] }, role: "DRIVER" },
      select: { id: true, name: true },
    }),
    input.blockId
      ? prisma.serviceBlock.findUnique({
          where: { id: input.blockId },
          include: {
            trips: {
              where: { status: { not: "CANCELLED" } },
              include: {
                tripStops: {
                  orderBy: { position: "asc" },
                  select: { stopId: true, stopName: true, position: true },
                },
              },
            },
          },
        })
      : Promise.resolve(null),
    prisma.trip.findMany({
      where: {
        status: { not: "CANCELLED" },
        departureTime: { lt: input.to },
        estimatedArrivalTime: {
          gt: new Date(input.from.getTime() - 24 * 60 * 60_000),
        },
        OR: [
          { busId: { in: [...input.busIds] } },
          ...(input.driverIds.length ? [{ driverId: { in: [...input.driverIds] } }] : []),
        ],
      },
      select: {
        id: true,
        busId: true,
        driverId: true,
        departureTime: true,
        estimatedArrivalTime: true,
        tripStops: {
          orderBy: { position: "asc" },
          select: { stopId: true, stopName: true, position: true },
        },
      },
    }),
  ]);
  return { route, buses, drivers, block, existingTrips };
}

export async function listTripRecords(
  query: ListTripsQuery,
  enforcedDriverId?: string,
  viewerStudentId?: string,
) {
  const where: Prisma.TripWhereInput = {};
  if (query.routeId) where.routeId = query.routeId;
  if (enforcedDriverId ?? query.driverId) {
    where.driverId = enforcedDriverId ?? query.driverId;
  }
  if (query.date) {
    const { startUtc, endUtcExclusive } = mytServiceDayBounds(query.date);
    if (viewerStudentId) {
      where.tripStops = { some: { plannedDeparture: { gte: startUtc, lt: endUtcExclusive } } };
    } else {
      where.departureTime = { gte: startUtc, lt: endUtcExclusive };
    }
  }

  const [records, viewer] = await Promise.all([
    prisma.trip.findMany({
    where,
    include: {
      route: {
        include: {
          line: true,
          routeStops: {
            orderBy: { position: "asc" },
            include: { stop: true },
          },
        },
      },
      bus: true,
      driver: { select: { id: true, name: true, email: true } },
      block: { select: { id: true, code: true, serviceDate: true } },
      tripStops: { orderBy: { position: "asc" } },
      bookings: { select: { status: true, checkedInAt: true } },
      waitlistEntries: { select: { status: true } },
      walkInJourneys: { select: { status: true } },
    },
    orderBy: { departureTime: "asc" },
    }),
    viewerStudentId
      ? prisma.user.findUnique({
          where: { id: viewerStudentId },
          select: { creditScore: true },
        })
      : Promise.resolve(null),
  ]);
  return records.map((record) => ({
    ...record,
    viewerCreditScore: viewer?.creditScore,
  }));
}

export async function findTripOperationalEvidence(tripId: string) {
  return prisma.tripStatusHistory.findMany({
    where: { tripId },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: 20,
    select: {
      id: true, fromStatus: true, toStatus: true, reason: true, occurredAt: true, operationalAction: true,
      actor: { select: { name: true } }, affectedTripStop: { select: { stopName: true } },
    },
  });
}

export async function findTripDetailRecord(tripId: string) {
  return prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      route: { select: { name: true, direction: true, line: true } },
      bus: { select: { plateNumber: true } },
      block: { select: { id: true, code: true, serviceDate: true } },
      driver: { select: { id: true, name: true } },
      tripStops: { orderBy: { position: "asc" } },
      tripSegments: {
        orderBy: { position: "asc" },
        include: {
          reservedSeatSegments: {
            include: {
              booking: {
                include: {
                  student: { select: { id: true, name: true, studentId: true } },
                  boardingTripStop: { select: { stopName: true } },
                  dropOffTripStop: { select: { stopName: true } },
                },
              },
            },
          },
          standingClaims: true,
        },
      },
      tripSeats: {
        orderBy: { seatNumber: "asc" },
      },
      waitlistEntries: {
        where: { status: "WAITING" },
        orderBy: [{ queuedAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          studentId: true,
          status: true,
          queuedAt: true,
          boardingTripStopId: true,
          dropOffTripStopId: true,
        },
      },
      locationSamples: {
        orderBy: { recordedAt: "desc" },
        take: 1,
      },
    },
  });
}

export async function createServiceBlockRecord(input: CreateServiceBlockInput) {
  return prisma.$transaction(async (transaction) => {
    await lockScheduleKey(transaction, `bus:${input.busId}`);
    const bus = await transaction.bus.findFirst({
      where: { id: input.busId, deletedAt: null, status: "ACTIVE" },
      select: { id: true },
    });
    if (!bus) throw new TripPersistenceError("BUS_NOT_ACTIVE");
    return transaction.serviceBlock.create({
      data: {
        code: input.code,
        serviceDate: new Date(`${input.serviceDate}T00:00:00.000Z`),
        busId: input.busId,
      },
      include: { bus: true, trips: true },
    });
  });
}

export async function listServiceBlockRecords() {
  return prisma.serviceBlock.findMany({
    include: {
      bus: true,
      trips: {
        orderBy: { blockSequence: "asc" },
        include: {
          route: { include: { line: true } },
          driver: { select: { id: true, name: true } },
          tripStops: {
            orderBy: { position: "asc" },
            select: { stopId: true, stopName: true, position: true },
          },
        },
      },
    },
    orderBy: [{ serviceDate: "desc" }, { code: "asc" }],
  });
}

export async function listDriverOperationRecords(driverId: string) {
  const candidates = await prisma.trip.findMany({
    where: {
      driverId,
      status: { in: ["NOT_STARTED", "BOARDING", "DEPARTED"] },
    },
    include: {
      route: { include: { line: true } },
      bus: { select: { plateNumber: true, status: true, deletedAt: true } },
      block: { select: { code: true } },
    },
    orderBy: [{ departureTime: "asc" }, { id: "asc" }],
  });
  const active = await prisma.trip.findMany({
    where: { busId: { in: candidates.map(({ busId }) => busId) }, status: { in: ["BOARDING", "DEPARTED"] } },
    select: { id: true, busId: true },
  });
  return candidates.map((trip) => ({
    ...trip,
    blockedByBus: trip.bus.status !== "ACTIVE" || trip.bus.deletedAt !== null ||
      active.some((other) => other.busId === trip.busId && other.id !== trip.id),
  }));
}
