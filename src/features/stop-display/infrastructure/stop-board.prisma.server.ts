import "server-only";

import { prisma } from "@/shared/db/prisma.server";

export function listDisplayStops() {
  return prisma.stop.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 150 });
}

export function listUpcomingStopTrips(stopId: string, now: Date) {
  return prisma.trip.findMany({
    where: {
      status: { in: ["NOT_STARTED", "BOARDING", "DEPARTED"] },
      tripStops: { some: {
        stopId, actualDeparture: null, passedAt: null,
        plannedDeparture: { lte: new Date(now.getTime() + 6 * 60 * 60_000) },
      } },
      OR: [
        { status: { in: ["BOARDING", "DEPARTED"] } },
        { departureTime: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
        { serviceConfirmedFor: { gte: new Date(now.getTime() - 30 * 60_000) } },
      ],
    },
    orderBy: [{ departureTime: "asc" }, { id: "asc" }], take: 64,
    select: {
      status: true, departureTime: true, delayMinutes: true, serviceConfirmedFor: true, driverId: true,
      seatedCapacity: true, standingCapacity: true,
      route: { select: { direction: true, line: { select: { code: true } } } },
      tripStops: { orderBy: { position: "asc" }, select: {
        stopId: true, position: true, stopName: true, latitude: true, longitude: true,
        plannedArrival: true, plannedDeparture: true, actualArrival: true, boardingStartedAt: true, actualDeparture: true, passedAt: true,
      } },
      tripSegments: { select: { position: true, _count: { select: { reservedSeatSegments: true, standingClaims: true } } } },
      locationSamples: { orderBy: { recordedAt: "desc" }, take: 1, select: { latitude: true, longitude: true, recordedAt: true, source: true } },
    },
  });
}
