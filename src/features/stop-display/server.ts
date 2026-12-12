import "server-only";

import { localStopEstimate } from "@/features/eta/public";
import { productPolicy } from "@/shared/config/policies";
import type { StopBoard, ServiceStatus } from "./domain/stop-board";
import { originServiceState, originRequestsSuspended } from "@/shared/domain/origin-service";
import { listDisplayStops, listUpcomingStopTrips } from "./infrastructure/stop-board.prisma.server";

export async function readStopBoard(requestedStop?: string, now = new Date()): Promise<StopBoard> {
  const stops = await listDisplayStops();
  const selected = stops.find((stop) => stop.id === requestedStop) ?? stops[0];
  const trips = selected ? await listUpcomingStopTrips(selected.id, now) : [];
  const services = trips.flatMap((trip) => {
    const destination = trip.tripStops.at(-1);
    const next = trip.tripStops.find(({ stopId }) => stopId === selected?.id);
    if (!next || !destination || next.position === destination.position || next.actualDeparture || next.passedAt) return [];
    const origin = originServiceState(trip, now, productPolicy);
    const unavailable = originRequestsSuspended(origin);
    const boarding = Boolean(next.boardingStartedAt || (next.actualArrival && origin === "OPERATING"));
    const stopsForEta = trip.tripStops.map((stop) => ({ ...stop, latitude: Number(stop.latitude), longitude: Number(stop.longitude) }));
    const location = trip.locationSamples[0];
    const estimate = unavailable || boarding ? null : localStopEstimate({
      ...trip, stops: stopsForEta,
      sample: location && { ...location, latitude: Number(location.latitude), longitude: Number(location.longitude) },
    }, stopsForEta[next.position]!, now, "arrival");
    const segment = trip.tripSegments.find(({ position }) => position === next.position);
    const delayed = trip.delayMinutes > 0 || Boolean(trip.serviceConfirmedFor && trip.serviceConfirmedFor > trip.departureTime) ||
      trip.tripStops.some((stop) => stop.position < next.position && stop.actualDeparture && stop.actualDeparture > stop.plannedDeparture);
    const status: ServiceStatus = boarding ? "Boarding" : origin === "SERVICE_UNCONFIRMED" ? "Unconfirmed"
      : origin === "AWAITING_STAFFING" ? "Unavailable" : delayed ? "Delayed" : origin === "OPERATING" ? "Operating" : "Scheduled";
    return [{
      destination: destination.stopName, direction: trip.route.direction, line: trip.route.line.code,
      status, scheduledAt: next.plannedDeparture.toISOString(),
      estimateAt: estimate && estimate.at >= now ? estimate.at.toISOString() : null,
      source: estimate?.source ?? null, sampledAt: estimate?.sampledAt?.toISOString() ?? null,
      capacity: !unavailable && segment ? {
        seated: Math.max(0, trip.seatedCapacity - segment._count.reservedSeatSegments),
        standing: Math.max(0, trip.standingCapacity - segment._count.standingClaims),
      } : null,
    }];
  }).sort((left, right) => Number(right.status === "Boarding") - Number(left.status === "Boarding") ||
    (left.estimateAt ?? left.scheduledAt).localeCompare(right.estimateAt ?? right.scheduledAt)).slice(0, 12);
  return { stops, selected: selected?.id ?? null, services, updatedAt: now.toISOString() };
}
