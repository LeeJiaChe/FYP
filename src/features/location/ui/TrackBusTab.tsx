"use client";

import { productPolicy } from "@/shared/config/policies";

import { StudentBookingEtaCard } from "@/features/eta/ui";
import { BusFront, Navigation, Ticket } from "lucide-react";
import BusLocationTracker from "./BusLocationTracker";
import { resolveStudentTrackingState } from "@/features/trips/public";
import { formatMytDate, formatMytTime } from "@/shared/time/operational-time";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";

interface TrackBusTabProps {
  trips: any[];
  loading: boolean;
  failed: boolean;
  reservation?: { boardingTripStopId: string; dropOffTripStopId: string };
  trackedTrip: any;
  preferredTripId?: string;
  bookingId?: string;
  setTrackedTrip: (trip: any) => void;
  user?: any;
  onBrowseTrips: () => void;
}

export default function TrackBusTab({
  loading,
  failed,
  reservation,
  trips,
  trackedTrip,
  preferredTripId,
  bookingId,
  setTrackedTrip,
  user,
  onBrowseTrips,
}: TrackBusTabProps) {
  const nowMs = useOperationalClock();
  const trackableTrips = trips.filter(
    (trip) =>
      resolveStudentTrackingState(trip.status, new Date(trip.departureTime), new Date(nowMs)) !==
      "UNAVAILABLE",
  );
  const selectedTrip =
    trackableTrips.find((trip) => trip.id === (trackedTrip?.id ?? preferredTripId)) ?? null;
  const selectedTrackingState = selectedTrip
    ? resolveStudentTrackingState(selectedTrip.status, new Date(selectedTrip.departureTime), new Date(nowMs))
    : "UNAVAILABLE";
  const stops = selectedTrip?.tripStops ?? [];
  const next = stops.find((stop: any) => !stop.actualDeparture && !stop.passedAt);
  const active = selectedTrackingState === "LIVE";
  const running = trackableTrips.filter((t) => ["BOARDING", "DEPARTED"].includes(t.status));
  return (
    <div className="shuttle-tracker">
      <h1 className="section-title">Track a shuttle</h1>
      <label>
        <Navigation size={18} aria-hidden /> Choose a service
        <select
          className="input-field"
          value={selectedTrip?.id ?? ""}
          onChange={(e) => setTrackedTrip({ id: e.target.value })}
        >
          <option value="">All services</option>
          {trackableTrips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.routeName} ({t.busPlateNumber}) ·{" "}
              {formatMytDate(t.departureTime, { day: "numeric", month: "short" })} ·{" "}
              {formatMytTime(t.departureTime)} MYT ·{" "}
              {t.status === "NOT_STARTED"
                ? Date.parse(t.departureTime) < nowMs
                  ? "Awaiting operation"
                  : "Upcoming"
                : "Live"}
            </option>
          ))}
        </select>
      </label>
      {failed && <p role="alert">Service updates unavailable. Stop information may be out of date.</p>}
      {selectedTrip ? (
        <div className="track-layout">
          <section className="stop-sequence">
            <header>
              <p>
                {selectedTrip.busPlateNumber} ·{" "}
                {active
                  ? next?.actualArrival
                    ? "At stop"
                    : "In service"
                  : selectedTrackingState === "AWAITING_OPERATION"
                    ? "Awaiting driver confirmation"
                    : "Scheduled"}
              </p>
              <h2>{selectedTrip.routeName}</h2>
              {!!selectedTrip.expectedDelayMinutes && (
                <strong>Expected delay · {selectedTrip.expectedDelayMinutes} min</strong>
              )}
            </header>
            {bookingId && <StudentBookingEtaCard key={bookingId} bookingId={bookingId} />}
            <p>Scheduled times · MYT</p>
            <ol>
              {stops.map((stop: any, i: number) => {
                const passed = Boolean(stop.actualDeparture || stop.passedAt);
                const current = active && stop.id === next?.id;
                return (
                  <li key={stop.id} className={current ? "here" : passed ? "passed" : ""}>
                    <span>{i + 1}</span>
                    <div>
                      {stop.stopName}
                      {passed && (
                        <small>Departed {formatMytTime(stop.actualDeparture ?? stop.passedAt)}</small>
                      )}
                      {current && <small>{stop.actualArrival ? "At this stop" : "Next stop"}</small>}
                      {reservation?.boardingTripStopId === stop.id && <small>Your pickup</small>}
                      {reservation?.dropOffTripStopId === stop.id && <small>Your destination</small>}
                    </div>
                    <time>
                      {formatMytTime(i === stops.length - 1 ? stop.plannedArrival : stop.plannedDeparture)}
                    </time>
                  </li>
                );
              })}
            </ol>
          </section>
          <div>
            {active && (
              <BusLocationTracker
                key={selectedTrip.id}
                tripId={selectedTrip.id}
                routeName={selectedTrip.routeName}
                stops={selectedTrip.routeStops || []}
                tripStops={stops}
                departureTime={selectedTrip.departureTime}
                estimatedArrivalTime={selectedTrip.estimatedArrivalTime}
                busPlateNumber={selectedTrip.busPlateNumber}
                status={selectedTrip.status}
              />
            )}
            {!active && (
              <div className="quiet-state">
                <p>
                  {selectedTrackingState === "AWAITING_OPERATION"
                    ? "The scheduled departure has passed. Boarding hasn’t started yet."
                    : "Position updates start when the shuttle is in service."}
                </p>
                <button
                  onClick={onBrowseTrips}
                  disabled={
                    (user?.creditScore ?? productPolicy.initialCredit) <
                    productPolicy.bookingRestrictionBelowCredit
                  }
                  className="btn-primary"
                >
                  <Ticket size={18} aria-hidden />
                  Browse departures
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {!failed && !trackableTrips.length && (
            <p role="status">
              {loading
                ? "Checking services…"
                : "No upcoming or active shuttles. Check back for the next timetable."}
            </p>
          )}
          {!!trackableTrips.length && (
            <>
              <h2>{running.length ? "In service" : "Scheduled services"}</h2>
              <div className="service-list">
                {(running.length ? running : trackableTrips).map((t) => (
                  <button key={t.id} onClick={() => setTrackedTrip({ id: t.id })}>
                    <BusFront aria-hidden />
                    <span>
                      <strong>{t.routeName}</strong>
                      <small>
                        {t.busPlateNumber} · {formatMytTime(t.departureTime)} MYT{" "}
                        {t.expectedDelayMinutes ? " · +" + t.expectedDelayMinutes + " min" : ""}
                      </small>
                    </span>
                    <Navigation size={18} aria-hidden />
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
