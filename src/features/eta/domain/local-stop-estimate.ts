export interface LocalEtaStop {
  readonly position: number;
  readonly plannedArrival: Date;
  readonly plannedDeparture: Date;
  readonly actualArrival: Date | null;
  readonly actualDeparture: Date | null;
  readonly passedAt: Date | null;
  readonly latitude: number;
  readonly longitude: number;
}

export interface LocalEtaTrip {
  readonly status: string;
  readonly departureTime: Date;
  readonly delayMinutes: number;
  readonly serviceConfirmedFor: Date | null;
  readonly stops: readonly LocalEtaStop[];
  readonly sample?: { latitude: number; longitude: number; recordedAt: Date; source: string };
}

export function localStopEstimate(trip: LocalEtaTrip, stop: LocalEtaStop, now: Date, target: "arrival" | "boarding") {
  if (stop.actualDeparture || stop.passedAt || trip.status === "ARRIVED" || trip.status === "CANCELLED") return null;
  const scheduled = target === "boarding" || stop.position === 0 ? stop.plannedDeparture : stop.plannedArrival;
  const nowMs = now.getTime();
  const last = trip.stops.findLast((candidate) => candidate.position < stop.position && (candidate.actualDeparture || candidate.passedAt));
  const recordedDeparture = last?.actualDeparture ?? last?.passedAt;
  const confirmedDelay = (trip.serviceConfirmedFor?.getTime() ?? trip.departureTime.getTime()) - trip.departureTime.getTime();
  const progressDelay = last && recordedDeparture ? recordedDeparture.getTime() - last.plannedDeparture.getTime() : 0;
  const fallback = scheduled.getTime() + Math.max(0, confirmedDelay, progressDelay, trip.delayMinutes * 60_000);
  const sample = trip.sample;
  const next = last && trip.stops.find(({ position }) => position === last.position + 1);
  const sampleAge = sample ? nowMs - sample.recordedAt.getTime() : Infinity;
  if (sample?.source === "SIMULATED" && sampleAge >= 0 && sampleAge <= 30_000 && last && next &&
      recordedDeparture && sample.recordedAt >= recordedDeparture && !next.actualArrival) {
    const latitudeSpan = next.latitude - last.latitude;
    const longitudeSpan = next.longitude - last.longitude;
    const spanSquared = latitudeSpan ** 2 + longitudeSpan ** 2;
    if (spanSquared > 0) {
      const progress = Math.min(1, Math.max(0, ((sample.latitude - last.latitude) * latitudeSpan + (sample.longitude - last.longitude) * longitudeSpan) / spanSquared));
      const legDuration = Math.max(60_000, next.plannedArrival.getTime() - last.plannedDeparture.getTime());
      const remaining = Math.max(0, scheduled.getTime() - next.plannedArrival.getTime());
      const estimatedAt = Math.max(nowMs, sample.recordedAt.getTime() + (1 - progress) * legDuration + remaining,
        scheduled.getTime() + Math.max(0, trip.delayMinutes * 60_000, confirmedDelay));
      return { at: new Date(estimatedAt), source: "SIMULATED" as const, sampledAt: sample.recordedAt };
    }
  }
  return { at: new Date(fallback), source: "TIMETABLE" as const, sampledAt: null };
}
