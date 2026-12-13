"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTripRealtime } from "@/features/realtime/ui";
import { BusFront, Check, RefreshCw } from "lucide-react";

import type { TripListItem } from "@/features/trips/public";
import { localStopEstimate } from "@/features/eta/public";
import { StudentBookingEtaCard } from "@/features/eta/ui";
import { formatMytTime, formatMytDate, toMytServiceDateKey } from "@/shared/time/operational-time";
import GoogleTelemetryMap from "./GoogleTelemetryMap";

interface TelemetryLocation {
  tripId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  source: "SIMULATED" | "GPS";
  ageMs: number;
}

interface BusLocationProps {
  trip: TripListItem;
  active: boolean;
  awaiting: boolean;
  bookingId?: string;
  reservation?: { boardingTripStopId: string; dropOffTripStopId: string; checkedInAt?: string | null };
}

function ageLabel(recordedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(recordedAt).getTime()) / 1_000));
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)} min ago`;
}

export default function BusLocationTracker({
  trip,
  active,
  awaiting,
  bookingId,
  reservation,
}: BusLocationProps) {
  const { id: tripId, busPlateNumber, tripStops = [] } = trip;
  const [location, setLocation] = useState<TelemetryLocation | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [browserMapFailed, setBrowserMapFailed] = useState(false);
  const browserMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "";
  const handleBrowserMapUnavailable = useCallback(() => setBrowserMapFailed(true), []);
  const geographicStops = useMemo(
    () =>
      tripStops.map((stop) => ({
        name: stop.stopName,
        latitude: Number(stop.latitude),
        longitude: Number(stop.longitude),
      })),
    [tripStops],
  );

  const fetchLatest = useCallback(async () => {
    try {
      const response = await fetch(`/api/trips/${tripId}/location`, { cache: "no-store" });
      if (!response.ok) throw new Error("Position unavailable");
      const body = await response.json();
      setFailed(false);
      setLocation(body.location ?? null);
    } catch {
      setFailed(true);
      // Keep the last sample visible with its age during a connection interruption.
    } finally {
      setNow(Date.now());
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    if (!active) return;
    const initialRefresh = window.setTimeout(() => void fetchLatest(), 0);
    const refreshTimer = window.setInterval(() => void fetchLatest(), 15_000);
    const ageTimer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(refreshTimer);
      window.clearInterval(ageTimer);
    };
  }, [fetchLatest, active]);

  useTripRealtime(active ? tripId : null, (event) => {
    if (event !== "occupancy.changed") void fetchLatest();
  });

  const stale = location && now - Date.parse(location.recordedAt) > 30_000;
  const nextIndex = tripStops.findIndex((stop) => !stop.actualDeparture && !stop.passedAt);
  const next = tripStops[nextIndex];
  const atStop = active && (next?.actualArrival || next?.boardingStartedAt);
  const boarded = Boolean(reservation?.checkedInAt);
  const target = tripStops.find(
    (stop) => stop.id === (boarded ? reservation?.dropOffTripStopId : reservation?.boardingTripStopId),
  );
  const reached = target && target === next && (target.actualArrival || target.boardingStartedAt);
  const delay = trip.expectedDelayMinutes ?? 0;
  const day = toMytServiceDateKey(trip.departureTime);
  const time = (stamp: string) => {
    const date = toMytServiceDateKey(stamp);
    return formatMytTime(stamp) + (date === day ? "" : date > day ? " +1d" : " −1d");
  };

  // Use the same projection as the anonymous stop board for an unbooked rider.
  // The personal estimate stays on the booking endpoint. A report is never added twice.
  const stops = tripStops.map((s) => ({
    ...s,
    plannedDeparture: new Date(s.plannedDeparture),
    plannedArrival: new Date(s.plannedArrival),
    actualArrival: s.actualArrival ? new Date(s.actualArrival) : null,
    actualDeparture: s.actualDeparture ? new Date(s.actualDeparture) : null,
    passedAt: s.passedAt ? new Date(s.passedAt) : null,
  }));
  const estimate =
    !bookingId && active && next && !atStop && now
      ? localStopEstimate(
          {
            status: trip.status,
            stops,
            departureTime: new Date(trip.departureTime),
            serviceConfirmedFor: null,
            delayMinutes: delay,
            sample:
              location && !failed && !stale
                ? { ...location, recordedAt: new Date(location.recordedAt) }
                : undefined,
          },
          stops[nextIndex],
          new Date(now),
          "arrival",
        )
      : null;
  const remaining = estimate ? Math.ceil((estimate.at.getTime() - now) / 60_000) : null;
  const routeEnd = tripStops.at(-1)?.stopName ?? trip.routeName;
  return (
    <div className="track-layout">
      <section className="trip-focus" aria-label="Service status">
        <header>
          <span>
            <BusFront size={18} aria-hidden />
            {busPlateNumber} · {formatMytDate(trip.departureTime, { day: "numeric", month: "short" })}
          </span>
          {delay > 0 && <b>Delay report +{delay} min</b>}
        </header>
        {awaiting ? (
          <>
            <h2>Awaiting departure</h2>
            <p>Boarding hasn’t started. Check back for a driver update.</p>
          </>
        ) : reached ? (
          <>
            <p>{boarded ? "Your destination" : "Your pickup"}</p>
            <h2>{target.stopName}</h2>
            <strong>{boarded ? "Arrived" : "At your stop"}</strong>
          </>
        ) : bookingId ? (
          <StudentBookingEtaCard
            key={bookingId + boarded}
            bookingId={bookingId}
            refreshIntervalMs={active ? 15000 : 60000}
            tracking
          />
        ) : next ? (
          <>
            <p>{active ? (atStop ? "At stop" : "Next stop") : "Scheduled departure"}</p>
            <h2>{next.stopName}</h2>
            {atStop ? (
              <strong>{next.boardingStartedAt ? "Boarding now" : "Arrived"}</strong>
            ) : !active ? (
              <strong>{time(next.plannedDeparture)} MYT</strong>
            ) : remaining !== null && estimate ? (
              estimate.at.getTime() < now ? (
                <strong>Awaiting arrival update</strong>
              ) : (
                <>
                  <strong>{remaining === 0 ? "Due" : "≈ " + remaining + " min"}</strong>
                  <p>
                    {estimate.source === "SIMULATED" ? "Simulated estimate" : "Schedule estimate"} ·{" "}
                    {time(estimate.at.toISOString())}
                  </p>
                </>
              )
            ) : (
              <p>Checking arrival…</p>
            )}
          </>
        ) : (
          <h2>Route complete</h2>
        )}
        {active ? (
          <footer>
            <div>
              {location ? (
                <>
                  <span>{location.source === "SIMULATED" ? "Simulated GPS / Prototype" : "GPS"}</span>
                  <small>
                    <span>Latest sample</span> · {ageLabel(location.recordedAt, now)}
                    {stale && " · Out of date"}
                  </small>
                </>
              ) : (
                <span>{loading ? "Checking location…" : "Waiting for a GPS update"}</span>
              )}
              {failed && <small role="alert">Couldn’t refresh the position.</small>}
            </div>
            <button onClick={() => void fetchLatest()} aria-label="Refresh position">
              <RefreshCw size={17} aria-hidden />
            </button>
          </footer>
        ) : (
          !awaiting && <footer>Position updates start when the shuttle is in service.</footer>
        )}
      </section>
      <section className="rail" aria-label="Route progress">
        <header>
          <h2>Toward {routeEnd}</h2>
          <span>MYT</span>
        </header>
        <ol>
          {tripStops.map((stop, i) => {
            const departed = stop.actualDeparture ?? stop.passedAt;
            const current = active && i === nextIndex;
            const busHere = current && (atStop || i === 0);
            const arrival = stop.actualArrival;
            const scheduled = i === 0 ? stop.plannedDeparture : stop.plannedArrival;
            const stamp = departed ?? arrival ?? scheduled;
            const tags = [
              current && (atStop ? "At stop" : "Next stop"),
              atStop && i === nextIndex + 1 && "Next stop",
              reservation?.boardingTripStopId === stop.id && "Your pickup",
              reservation?.dropOffTripStopId === stop.id && "Your destination",
            ].filter(Boolean);
            return (
              <li
                key={stop.id}
                className={departed ? "passed" : current ? "here" : ""}
                aria-current={current ? "step" : undefined}
              >
                <span className="station">{departed && <Check size={13} strokeWidth={3} aria-hidden />}</span>
                {current && (
                  <span
                    className={busHere ? "vehicle" : "vehicle between"}
                    role="img"
                    aria-label={busHere ? "Shuttle at stop" : "Shuttle on this segment"}
                  >
                    <BusFront size={17} aria-hidden />
                  </span>
                )}
                <div>
                  {stop.stopName}
                  {tags.length > 0 && <small>{tags.join(" · ")}</small>}
                </div>
                <time dateTime={stamp}>
                  {time(stamp)}
                  <small>
                    {stop.actualDeparture
                      ? "Departed"
                      : stop.passedAt
                        ? "Passed"
                        : arrival
                          ? "Arrived"
                          : i === 0
                            ? "Sched. dep."
                            : "Sched. arr."}
                  </small>
                </time>
              </li>
            );
          })}
        </ol>
        <p>Stop progress follows driver updates. Scheduled times exclude reported delays.</p>
      </section>
      {location && browserMapsKey && !browserMapFailed && (
        <GoogleTelemetryMap
          apiKey={browserMapsKey}
          location={location}
          stops={geographicStops}
          busPlateNumber={busPlateNumber ?? "Shuttle"}
          onUnavailable={handleBrowserMapUnavailable}
        />
      )}
    </div>
  );
}
