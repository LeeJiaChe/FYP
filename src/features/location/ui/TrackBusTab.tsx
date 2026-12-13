"use client";

import { productPolicy } from "@/shared/config/policies";

import type { TripListItem } from "@/features/trips/public";
import { BusFront, Navigation, Ticket } from "lucide-react";
import BusLocationTracker from "./BusLocationTracker";
import { resolveStudentTrackingState } from "@/features/trips/public";
import { formatMytDate, formatMytTime } from "@/shared/time/operational-time";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";

interface TrackBusTabProps {
  trips: TripListItem[];
  loading: boolean;
  failed: boolean;
  reservation?: { boardingTripStopId: string; dropOffTripStopId: string; checkedInAt?: string | null };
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
  const active = selectedTrackingState === "LIVE";
  const running = trackableTrips.filter((t) => ["BOARDING", "DEPARTED"].includes(t.status));
  return (
    <div className="shuttle-tracker">
      <header className="track-picker">
        <h1 className="section-title">Track a shuttle</h1>
        <label>
          <Navigation size={17} aria-hidden /> <span>{selectedTrip ? "Change" : "Choose"}</span>
          <select
            className="input-field"
            aria-label="Choose a service"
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
      </header>
      {failed && <p role="alert">Service updates unavailable. Stop information may be out of date.</p>}
      {selectedTrip ? (
        <>
          <BusLocationTracker
            key={selectedTrip.id}
            trip={selectedTrip}
            active={active}
            bookingId={bookingId}
            reservation={reservation}
            awaiting={selectedTrackingState === "AWAITING_OPERATION"}
          />
          {!active && (
            <button
              onClick={onBrowseTrips}
              disabled={
                (user?.creditScore ?? productPolicy.initialCredit) <
                productPolicy.bookingRestrictionBelowCredit
              }
              className="btn-secondary"
            >
              <Ticket size={18} aria-hidden />
              Browse departures
            </button>
          )}
        </>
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
