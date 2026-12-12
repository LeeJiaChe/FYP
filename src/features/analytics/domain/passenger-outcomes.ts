import type { OperationsAnalyticsRawData } from "../infrastructure/analytics.prisma.server";
import { isAdministrativeCleanupTrip } from "./metrics";

type Trip = OperationsAnalyticsRawData["trips"][number];
type Booking = Trip["bookings"][number];
type WalkIn = Trip["walkInJourneys"][number];
type Wait = Trip["waitlistEntries"][number];
type Intent = Trip["walkInIntents"][number];

type Rider = { kind: "reserved"; record: Booking } | { kind: "standing"; record: WalkIn };
type Unserved = { kind: "waitlist"; record: Wait } | { kind: "standing"; record: Intent };

export function passengerOutcomesForTrip(trip: Trip) {
  const riders = new Map<string, Rider>();
  for (const booking of trip.bookings) {
    if (booking.checkedInAt) riders.set(booking.studentId ?? booking.id, { kind: "reserved", record: booking });
  }
  for (const journey of trip.walkInJourneys) {
    const identity = journey.studentId ?? journey.id;
    if (!riders.has(identity)) riders.set(identity, { kind: "standing", record: journey });
  }

  const unserved = new Map<string, Unserved>();
  const waiting = trip.waitlistEntries.filter((entry) => entry.status === "EXPIRED" && entry.outcomeReason === "BOARDING_CAPACITY_CLOSED");
  for (const entry of waiting) {
    const identity = entry.studentId ?? entry.id;
    if (!riders.has(identity) && !unserved.has(identity)) unserved.set(identity, { kind: "waitlist", record: entry });
  }
  const full = trip.walkInIntents.filter((intent) => intent.status === "REJECTED_FULL" && intent.outcomeReason === "FINAL_CAPACITY_REJECTION");
  for (const intent of full) {
    const identity = intent.studentId ?? intent.id;
    if (!riders.has(identity)) unserved.set(identity, { kind: "standing", record: intent });
  }
  return { riders: [...riders.values()], unserved: [...unserved.values()] };
}

export function summarizePassengerOutcomes(trips: readonly Trip[]) {
  const totals = {
    tripsWithEvidence: 0, bookedJourneys: 0, completedJourneys: 0, interruptedJourneys: 0,
    unservedCapacity: 0, voluntaryWithdrawals: 0, serviceCausedCancellations: 0, restrictedRequests: 0,
    latePromotionExempt: 0, correctedNoShows: 0, chargeableNoShows: 0,
    qualifyingSegmentDepartures: 0, inferredRiderSegments: 0, departedSegmentCapacity: 0,
    earlyDepartures: 0, onTimeDepartures: 0, delayedDepartures: 0, unknownLegacyDemand: 0,
  };
  for (const trip of trips) {
    if (isAdministrativeCleanupTrip(trip)) continue;
    const { riders, unserved } = passengerOutcomesForTrip(trip);
    const requests = [...trip.bookings, ...trip.waitlistEntries, ...trip.walkInIntents];
    totals.tripsWithEvidence += Number(requests.length > 0 || riders.length > 0);
    // Booking records are durable evidence that a seat was issued, including seats subsequently released.
    totals.bookedJourneys += trip.bookings.length;
    totals.completedJourneys += riders.filter(({ record }) => record.status === "COMPLETED").length;
    totals.interruptedJourneys += riders.filter(({ record }) => record.status === "INTERRUPTED").length;
    totals.unservedCapacity += unserved.length;
    const demand = new Map<string, string>();
    for (const request of requests) {
      const reason = request.outcomeReason;
      if (!reason) continue;
      const key = request.studentId ?? request.id;
      const previous = demand.get(key);
      if (reason === "SERVICE_CANCELLED" || reason === "SERVICE_INTERRUPTED") demand.set(key, "SERVICE");
      else if (["CREDIT_RESTRICTED", "PASSENGER_ENTITLEMENT_CONFLICT", "ACCOUNT_INACTIVE"].includes(reason) && previous !== "SERVICE") demand.set(key, "RESTRICTED");
      else if (reason === "PASSENGER_CANCELLED" && !previous) demand.set(key, "WITHDRAWN");
    }
    for (const { record } of [...riders, ...unserved]) demand.delete(record.studentId ?? record.id);
    totals.voluntaryWithdrawals += [...demand.values()].filter((kind) => kind === "WITHDRAWN").length;
    totals.serviceCausedCancellations += [...demand.values()].filter((kind) => kind === "SERVICE").length;
    totals.restrictedRequests += [...demand.values()].filter((kind) => kind === "RESTRICTED").length;
    totals.unknownLegacyDemand += new Set([...trip.waitlistEntries, ...trip.walkInIntents].filter((request) =>
      !request.outcomeReason && ["EXPIRED", "REJECTED_FULL"].includes(request.status)).map((request) => request.studentId ?? request.id)).size;
    const noShows = trip.bookings.filter(({ status }) => status === "NO_SHOW");
    totals.latePromotionExempt += noShows.filter(({ outcomeReason }) => outcomeReason === "LATE_PROMOTION_EXEMPT").length;
    totals.correctedNoShows += noShows.filter(({ penalty, outcomeReason }) => penalty?.status === "OVERTURNED" || outcomeReason === "OPERATOR_ERROR_CORRECTED").length;
    totals.chargeableNoShows += noShows.filter(({ penalty }) => penalty && penalty.status !== "OVERTURNED").length;
    const origin = trip.tripStops[0];
    if (origin?.actualDeparture) {
      const deviation = origin.actualDeparture.getTime() - origin.plannedDeparture.getTime();
      if (deviation < 0) totals.earlyDepartures++;
      else if (deviation <= 5 * 60_000) totals.onTimeDepartures++;
      else totals.delayedDepartures++;
    }
    for (const segment of trip.tripSegments) {
      const departure = trip.tripStops[segment.position]?.actualDeparture;
      if (!departure) continue;
      totals.qualifyingSegmentDepartures++;
      totals.departedSegmentCapacity += trip.seatedCapacity + trip.standingCapacity;
      for (const rider of riders) {
        const { record } = rider;
        const boardedAt = rider.kind === "reserved" ? rider.record.checkedInAt : rider.record.boardedAt;
        if (boardedAt && boardedAt <= departure &&
            record.boardingTripStop.position <= segment.position && record.dropOffTripStop.position > segment.position &&
            (!record.actualAlightedAt || record.actualAlightedAt > departure)) totals.inferredRiderSegments++;
      }
    }
  }
  return totals;
}
