"use client";

import { useState } from "react";
import { CalendarClock, Plus, Search, XCircle } from "lucide-react";
import { formatMytDate, formatMytTime } from "@/shared/time/operational-time";

export default function TripsTab({
  initialReviewOnly = false,
  blocks = [],
  isDriverPortal = false,
  trips,
  onOpenModal,
  onOpenBulk,
  onCreateBlock,
  onEditTrip,
  onCancelTrip,
  onConfirmService,
  onCorrectArrival,
}: {
  initialReviewOnly?: boolean;
  blocks?: { id: string; code: string; busPlateNumber: string }[];
  isDriverPortal?: boolean;
  trips: any[];
  onOpenModal?: (() => void) | null;
  onOpenBulk?: (() => void) | null;
  onCreateBlock?: (() => void) | null;
  onEditTrip?: ((trip: any) => void) | null;
  onCorrectArrival?: (tripId: string, stop: { id: string; stopName: string; actualArrival: string }) => void;
  onConfirmService?: (trip: any) => void;
  onCancelTrip?: ((trip: any) => void) | null;
}) {
  const [scope, setScope] = useState(initialReviewOnly ? "Review" : "All");
  const [query, setQuery] = useState("");
  const shown = trips.filter((trip) => {
    const match = [trip.routeName, trip.driverName, trip.busPlateNumber, trip.blockCode]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    if (!match) return false;
    if (scope === "Review") return ["SERVICE_UNCONFIRMED", "AWAITING_STAFFING"].includes(trip.serviceState);
    if (scope === "Active") return ["BOARDING", "DEPARTED"].includes(trip.status);
    if (scope === "Scheduled") return trip.status === "NOT_STARTED";
    return true;
  });
  const grouped = shown.reduce<Record<string, any[]>>((result, trip) => {
    const key = formatMytDate(trip.departureTime, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    (result[key] ||= []).push(trip);
    return result;
  }, {});
  return (
    <div className="management-view timetable-view animate-fade-in">
      <header className="management-header">
        <div>
          <p className="eyebrow">Scheduling</p>
          <h1 className="section-title">Timetable</h1>
          <p className="section-subtitle">
            {shown.length} of {trips.length} services · Malaysia time
          </p>
        </div>
        {!isDriverPortal && (
          <div className="row-actions">
            {onCreateBlock && (
              <button onClick={onCreateBlock} className="btn-secondary">
                <Plus aria-hidden className="size-4" /> Create service block
              </button>
            )}
            {onOpenModal && (
              <button onClick={onOpenModal} className="btn-primary">
                <Plus aria-hidden className="size-4" /> Schedule Trip
              </button>
            )}
            {onOpenBulk && (
              <button onClick={onOpenBulk} className="btn-secondary">
                <CalendarClock aria-hidden className="size-4" /> Generate timetable
              </button>
            )}
          </div>
        )}
      </header>
      <div className="schedule-tools">
        <label>
          <Search size={17} aria-hidden />
          <input
            className="input-field"
            type="search"
            aria-label="Search schedule"
            placeholder="Route, bus, driver or block"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div role="group" aria-label="Filter services">
          {(isDriverPortal ? ["All", "Active", "Scheduled"] : ["All", "Active", "Scheduled", "Review"]).map(
            (name) => (
              <button key={name} aria-pressed={scope === name} onClick={() => setScope(name)}>
                {name}
              </button>
            ),
          )}
        </div>
      </div>
      {!!blocks.length && (
        <details className="schedule-blocks">
          <summary>Service blocks ({blocks.length})</summary>
          {blocks.map((block) => (
            <button
              key={block.id}
              className="btn-ghost"
              onClick={() => {
                setQuery(block.code);
                setScope("All");
              }}
            >
              {block.code} · {block.busPlateNumber}
            </button>
          ))}
        </details>
      )}
      {!shown.length && <p role="status">No services match this view.</p>}
      <div className="timetable-days">
        {Object.entries(grouped).map(([date, dateTrips]) => (
          <section key={date}>
            <h2>{date}</h2>
            <div>
              {dateTrips
                .sort((a, b) => new Date(a.departureTime).getTime() - new Date(b.departureTime).getTime())
                .map((trip) => (
                  <article key={trip.id}>
                    <time>{formatMytTime(trip.departureTime)}</time>
                    <div className="timetable-route">
                      <strong>{trip.routeName}</strong>
                      <span>
                        {trip.busPlateNumber} {!isDriverPortal && "· "}
                        {!isDriverPortal && (trip.driverName || "Unassigned driver")}
                      </span>
                      {trip.blockCode && (
                        <>
                          <small>
                            {trip.blockCode} · Seq {trip.blockSequence}
                            {trip.continuityFromPrevious?.status &&
                            trip.continuityFromPrevious.status !== "CONTINUOUS_OK"
                              ? ` · ${trip.continuityFromPrevious.status.replaceAll("_", " ")}`
                              : ""}
                          </small>
                          {trip.continuityFromPrevious?.status !== "CONTINUOUS_OK" &&
                            trip.continuityFromPrevious?.message && (
                              <details className="transition-note">
                                <summary>Check block continuity</summary>
                                {trip.continuityFromPrevious.message}
                              </details>
                            )}
                        </>
                      )}
                      {trip.busTransitionFromPrevious?.status !== "CONTINUOUS_OK" &&
                        trip.busTransitionFromPrevious?.message && (
                          <details className="transition-note">
                            <summary>Check bus transfer</summary>
                            {trip.busTransitionFromPrevious.message}
                          </details>
                        )}
                    </div>
                    <div className="timetable-load">
                      <span>
                        {trip.seatedCapacity} seated + {trip.standingCapacity} standing
                      </span>
                      <small>
                        Reserved {trip.stats?.confirmedReserved ?? 0} · Boarded{" "}
                        {(trip.stats?.boardedReserved ?? 0) + (trip.stats?.walkInBoarded ?? 0)} · Waiting{" "}
                        {trip.stats?.waitlistWaiting ?? 0}
                      </small>
                    </div>
                    <span
                      className={`badge ${trip.interruptedAt || trip.status === "CANCELLED" ? "badge-red" : trip.status === "ARRIVED" ? "badge-green" : trip.delayMinutes || ["SERVICE_UNCONFIRMED", "AWAITING_STAFFING"].includes(trip.serviceState) ? "badge-amber" : "badge-blue"}`}
                    >
                      {trip.interruptedAt
                        ? "Interrupted"
                        : trip.serviceState === "SERVICE_UNCONFIRMED"
                          ? "Unconfirmed"
                          : trip.serviceState === "AWAITING_STAFFING"
                            ? "Awaiting staffing"
                            : trip.status === "NOT_STARTED"
                              ? "Scheduled"
                              : trip.status === "DEPARTED"
                                ? "In service"
                                : trip.status.charAt(0) + trip.status.slice(1).toLowerCase()}
                      {trip.delayMinutes ? ` · +${trip.delayMinutes} min` : ""}
                    </span>
                    <div className="row-actions">
                      {trip.status === "DEPARTED" &&
                        onCorrectArrival &&
                        trip.tripStops
                          ?.filter(
                            (stop: {
                              position: number;
                              actualArrival?: string;
                              actualDeparture?: string;
                              passedAt?: string;
                            }) =>
                              stop.position > 0 &&
                              stop.actualArrival &&
                              !stop.actualDeparture &&
                              !stop.passedAt,
                          )
                          .slice(-1)
                          .map((stop: { id: string; stopName: string; actualArrival: string }) => (
                            <button
                              key={stop.id}
                              type="button"
                              className="btn-ghost"
                              onClick={() => onCorrectArrival(trip.id, stop)}
                            >
                              Correct arrival
                            </button>
                          ))}
                      {trip.serviceState === "SERVICE_UNCONFIRMED" && onConfirmService && (
                        <button className="btn-ghost" onClick={() => onConfirmService(trip)}>
                          Confirm service
                        </button>
                      )}
                      {trip.status === "NOT_STARTED" && !isDriverPortal && onEditTrip && (
                        <button onClick={() => onEditTrip(trip)} className="btn-ghost">
                          <CalendarClock aria-hidden className="size-3.5" /> Reschedule
                        </button>
                      )}
                      {!["ARRIVED", "CANCELLED"].includes(trip.status) && !isDriverPortal && onCancelTrip && (
                        <button onClick={() => onCancelTrip(trip)} className="btn-ghost danger">
                          <XCircle aria-hidden className="size-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </article>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
