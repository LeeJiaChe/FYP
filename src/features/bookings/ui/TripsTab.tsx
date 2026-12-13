"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  BusFront,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  MapPin,
  RefreshCw,
  Search,
  Ticket,
} from "lucide-react";
import type { TripListItem } from "@/features/trips/public";
import { formatMytDate, formatMytTime, toMytServiceDateKey } from "@/shared/time/operational-time";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";

interface TripsTabProps {
  shortcut?: TripListItem;
  failed: boolean;
  loading: boolean;
  routes: any[];
  trips: any[];
  isBookingRestricted?: boolean;
  onRefresh: () => void;
  onOpenSeatModal: (tripId: string, boardingTripStopId: string, dropOffTripStopId: string) => void;
  onTrackTrip: (trip: any) => void;
}

function dateKey(value: string | Date) {
  return toMytServiceDateKey(value);
}

function readableDate(value: string) {
  return formatMytDate(`${value}T00:00:00+08:00`);
}

export function eligibilityMessage(reason?: string, opensAt?: string) {
  if (reason === "BOOKING_NOT_OPEN")
    return opensAt
      ? `Booking opens ${formatMytDate(opensAt)} at ${formatMytTime(opensAt)} MYT.`
      : "Booking has not opened yet.";
  if (reason === "SERVICE_UNCONFIRMED") return "Service is awaiting operational confirmation.";
  if (reason === "BOOKING_CLOSED") return "Booking closed when boarding began at this stop.";
  if (reason === "TRIP_CANCELLED") return "This Trip was cancelled.";
  if (reason === "TRIP_COMPLETED") return "This Trip has completed.";
  if (reason === "CREDIT_RESTRICTED") return "Reservation is restricted by your passenger credit standing.";
  if (reason === "FULL") return "All seats taken. You can check waitlist options.";
  return "Check availability for this journey.";
}

export default function TripsTab({
  shortcut,
  loading,
  failed,
  onTrackTrip,
  routes,
  trips,
  isBookingRestricted,
  onRefresh,
  onOpenSeatModal,
}: TripsTabProps) {
  const [query, setQuery] = useState("");
  const [fromStop, setFromStop] = useState(shortcut?.tripStops?.[0]?.stopName ?? "");
  const [toStop, setToStop] = useState(shortcut?.tripStops?.at(-1)?.stopName ?? "");
  const [travelDate, setTravelDate] = useState(shortcut ? dateKey(shortcut.departureTime) : "");
  const departureSectionRef = useRef<HTMLElement>(null);
  const nowMs = useOperationalClock();
  const refreshedOpeningRef = useRef<string | null>(null);

  const allStops = useMemo(() => {
    const values = new Set<string>();
    routes.forEach((route) => route.stops?.forEach((stop: string) => values.add(stop)));
    return Array.from(values);
  }, [routes]);

  const destinationStops = useMemo(() => {
    if (!fromStop) return [];
    const values = new Set<string>();
    routes.forEach((route) => {
      const fromIndex = route.stops?.indexOf(fromStop) ?? -1;
      if (fromIndex < 0) return;
      route.stops.slice(fromIndex + 1).forEach((stop: string) => values.add(stop));
    });
    return Array.from(values);
  }, [fromStop, routes]);

  const matchingTrips = useMemo(() => {
    if (!fromStop || !toStop) return [];
    return trips.flatMap((trip) => {
      const boardingIndex = trip.tripStops?.findIndex((stop: any) => stop.stopName === fromStop) ?? -1;
      const dropOffIndex = trip.tripStops?.findIndex((stop: any) => stop.stopName === toStop) ?? -1;
      if (boardingIndex < 0 || dropOffIndex <= boardingIndex) return [];
      return [
        {
          ...trip,
          boardingStop: trip.tripStops[boardingIndex],
          dropOffStop: trip.tripStops[dropOffIndex],
        },
      ];
    });
  }, [fromStop, toStop, trips]);

  const availableDates = useMemo(
    () =>
      Array.from(new Set(matchingTrips.map((trip) => dateKey(trip.boardingStop.plannedDeparture)))).sort(),
    [matchingTrips],
  );

  const departures = matchingTrips
    .filter((trip) => !travelDate || dateKey(trip.boardingStop.plannedDeparture) === travelDate)
    .sort(
      (a, b) =>
        new Date(a.boardingStop?.plannedDeparture ?? a.departureTime).getTime() -
        new Date(b.boardingStop?.plannedDeparture ?? b.departureTime).getTime(),
    );

  useEffect(() => {
    const opening = departures.find(
      (trip) =>
        trip.boardingStop?.bookingEligibility?.reason === "BOOKING_NOT_OPEN" &&
        trip.boardingStop.bookingEligibility.opensAt &&
        new Date(trip.boardingStop.bookingEligibility.opensAt).getTime() <= nowMs,
    );
    if (!opening || refreshedOpeningRef.current === opening.id) return;
    refreshedOpeningRef.current = opening.id;
    onRefresh();
  }, [departures, nowMs, onRefresh]);

  function chooseFrom(value: string) {
    setQuery("");
    setFromStop(value);
    setToStop("");
    setTravelDate("");
  }

  function chooseTo(value: string) {
    setQuery("");
    setToStop(value);
    setTravelDate("");
  }

  function chooseDate(value: string) {
    setTravelDate(value);
    if (!value || !window.matchMedia("(max-width: 767px)").matches) return;
    window.requestAnimationFrame(() => {
      departureSectionRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    });
  }

  const reverse =
    fromStop &&
    toStop &&
    routes.some((r) => r.stops?.includes(toStop) && r.stops.indexOf(fromStop) > r.stops.indexOf(toStop));
  const choices = fromStop ? destinationStops : allStops;
  const filteredStops = choices.filter((stop) => stop.toLowerCase().includes(query.trim().toLowerCase()));
  const today = dateKey(new Date(nowMs));

  return (
    <div className="plan">
      <header>
        <h1 className="section-title">Book a shuttle</h1>
        <button aria-label="Refresh departures" onClick={onRefresh}>
          <RefreshCw size={19} aria-hidden />
        </button>
      </header>
      {isBookingRestricted && (
        <p role="alert">Your credit restricts reservations. You can still browse departures.</p>
      )}
      <div className="plan-columns">
        <section className="itinerary" aria-label="Journey details">
          <div className="endpoints">
            <label>
              <span>From</span>
              {fromStop && (
                <strong aria-hidden>
                  {fromStop}
                  <ChevronDown size={16} />
                </strong>
              )}
              <select aria-label="From" value={fromStop} onChange={(e) => chooseFrom(e.target.value)}>
                <option value="">Boarding stop</option>
                {allStops.map((stop) => (
                  <option key={stop}>{stop}</option>
                ))}
              </select>
            </label>
            <label>
              <span>To</span>
              {toStop && (
                <strong aria-hidden>
                  {toStop}
                  <ChevronDown size={16} />
                </strong>
              )}
              <select
                aria-label="Where are you going?"
                disabled={!fromStop}
                value={toStop}
                onChange={(e) => chooseTo(e.target.value)}
              >
                <option value="">Destination</option>
                {destinationStops.map((stop) => (
                  <option key={stop}>{stop}</option>
                ))}
              </select>
            </label>
            {reverse && (
              <button
                aria-label="Swap stops"
                onClick={() => {
                  setFromStop(toStop);
                  chooseTo(fromStop);
                }}
              >
                <ArrowDownUp size={19} aria-hidden />
              </button>
            )}
          </div>
          {toStop && (
            <>
              <label className="travel-day">
                <CalendarDays size={19} aria-hidden />
                Date
                <select value={travelDate} onChange={(e) => chooseDate(e.target.value)}>
                  <option value="">All available dates</option>
                  {availableDates.map((d) => (
                    <option key={d} value={d}>
                      {readableDate(d)}
                    </option>
                  ))}
                </select>
              </label>
              {availableDates.length > 1 && (
                <div className="directions">
                  {availableDates.slice(0, 3).map((d) => (
                    <button key={d} aria-pressed={travelDate === d} onClick={() => chooseDate(d)}>
                      {d === today
                        ? "Today"
                        : formatMytDate(d + "T00:00:00+08:00", { weekday: "short", day: "numeric" })}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        <section ref={departureSectionRef} className="route-results">
          {failed && <p role="alert">Couldn’t update departures. Refresh to try again.</p>}
          {!toStop ? (
            <>
              <h2>{fromStop ? "Choose a destination" : "Where will you board?"}</h2>
              {(choices.length > 5 || query) && (
                <label className="stop-search">
                  <Search size={18} aria-hidden />
                  <input
                    type="search"
                    aria-label="Search stops"
                    placeholder="Search by stop name"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              )}
              <div className="stop-choices">
                {filteredStops.map((stop) => (
                  <button key={stop} onClick={() => (fromStop ? chooseTo(stop) : chooseFrom(stop))}>
                    <MapPin size={18} aria-hidden />
                    {stop}
                    <ChevronRight aria-hidden size={17} />
                  </button>
                ))}
                {!!choices.length && !filteredStops.length && (
                  <p role="status">
                    No matching stops.{" "}
                    <button type="button" onClick={() => setQuery("")}>
                      Show all stops
                    </button>
                  </p>
                )}
                {!choices.length && (
                  <p role="status">
                    {loading
                      ? "Loading stops…"
                      : fromStop
                        ? "No onward stops. Try another boarding stop."
                        : "No boarding stops available."}
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <h2>{travelDate ? "Choose a departure" : "Available departures"}</h2>
              {!departures.length && !failed && (
                <p className="quiet-state" role="status">
                  {loading
                    ? "Checking departures…"
                    : "No services scheduled for these stops. Try another destination."}
                </p>
              )}
              {departures.map((trip) => {
                const start = new Date(trip.boardingStop.plannedDeparture);
                const end = new Date(trip.dropOffStop.plannedArrival);
                const eligibility = trip.boardingStop.bookingEligibility;
                const available =
                  (eligibility?.canReserve && !isBookingRestricted) ||
                  eligibility?.canJoinWaitlist ||
                  eligibility?.canCreateWalkInIntent;
                return (
                  <article className="departure" key={trip.id}>
                    {!travelDate && <p>{readableDate(dateKey(start))}</p>}
                    <p className="schedule-label">
                      <span>Scheduled departure</span>
                      <span>Arrival</span>
                    </p>
                    <div>
                      <time dateTime={start.toISOString()}>{formatMytTime(start)}</time>
                      <span>{Math.round((+end - +start) / 60000)} min</span>
                      <strong>
                        {formatMytTime(end)}
                        {dateKey(start) !== dateKey(end) && " +1d"}
                      </strong>
                    </div>

                    <p className="service-summary">
                      <BusFront size={16} aria-hidden />
                      <span>
                        {trip.routeName} · {trip.busPlateNumber}
                        {trip.status === "DEPARTED"
                          ? " · In service"
                          : trip.status === "BOARDING"
                            ? " · Boarding"
                            : ""}
                      </span>
                    </p>
                    {!!trip.expectedDelayMinutes && <b>Expected delay · {trip.expectedDelayMinutes} min</b>}
                    {eligibility?.reason !== "AVAILABLE" && (
                      <p>{eligibilityMessage(eligibility?.reason, eligibility?.opensAt)}</p>
                    )}
                    <footer>
                      <button
                        className="btn-primary"
                        disabled={!available}
                        onClick={() => onOpenSeatModal(trip.id, trip.boardingStop.id, trip.dropOffStop.id)}
                      >
                        <Ticket size={18} aria-hidden />
                        {available ? "Review journey" : "Unavailable"}
                      </button>
                      {["BOARDING", "DEPARTED"].includes(trip.status) && (
                        <button className="btn-secondary" onClick={() => onTrackTrip(trip)}>
                          Track bus
                        </button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
