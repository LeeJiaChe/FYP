"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTripRealtime } from "@/features/realtime/ui";
import { Bus, RefreshCw } from "lucide-react";

import GoogleTelemetryMap from "./GoogleTelemetryMap";

interface TelemetryLocation {
  tripId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  source: "SIMULATED" | "GPS";
  ageMs: number;
}

interface TripStopCoordinate {
  name?: string;
  stopName?: string;
  latitude: number;
  longitude: number;
}

interface BusLocationProps {
  tripId: string;
  routeName: string;
  stops: string[];
  tripStops?: TripStopCoordinate[];
  departureTime: string;
  estimatedArrivalTime: string;
  busPlateNumber: string;
  status: string;
}

function ageLabel(recordedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(recordedAt).getTime()) / 1_000));
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)} min ago`;
}

export default function BusLocationTracker({ tripId, tripStops = [], busPlateNumber }: BusLocationProps) {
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
        name: stop.stopName ?? stop.name ?? "Route stop",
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
      setNow(Date.now());
    } catch {
      setFailed(true);
      // Keep the last sample visible with its age during a connection interruption.
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void fetchLatest(), 0);
    const refreshTimer = window.setInterval(() => void fetchLatest(), 15_000);
    const ageTimer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(refreshTimer);
      window.clearInterval(ageTimer);
    };
  }, [fetchLatest, tripId]);

  useTripRealtime(tripId, (event) => {
    if (event !== "occupancy.changed") void fetchLatest();
  });

  const stale = location && now - Date.parse(location.recordedAt) > 30_000;
  // Normalize both the sample and the stop coordinates in the same frame.
  // No position is inferred from planned arrival or departure times.
  const coordinates = location ? [...geographicStops, location] : geographicStops;
  const latitudes = coordinates.map((p) => p.latitude);
  const longitudes = coordinates.map((p) => p.longitude);
  const project = (value: number, values: number[]) => {
    const min = Math.min(...values);
    const range = Math.max(...values) - min;
    return range ? 10 + (80 * (value - min)) / range : 50;
  };
  const points = coordinates.map((p) => ({
    x: project(p.longitude, longitudes),
    y: 100 - project(p.latitude, latitudes),
  }));
  const marker = points.at(-1);
  const map = browserMapsKey && !browserMapFailed;

  return (
    <section className="position">
      <header>
        <h2>Shuttle position</h2>
        <button onClick={() => void fetchLatest()} aria-label="Refresh position">
          <RefreshCw size={18} aria-hidden />
        </button>
      </header>
      {failed && <p role="alert">Couldn’t refresh the position.</p>}
      {location && marker ? (
        <>
          <p>{location.source === "SIMULATED" ? "Simulated GPS / Prototype" : "GPS"}</p>
          {map ? (
            <GoogleTelemetryMap
              apiKey={browserMapsKey}
              location={location}
              stops={geographicStops}
              busPlateNumber={busPlateNumber}
              onUnavailable={handleBrowserMapUnavailable}
            />
          ) : (
            <div
              className="coordinate-route"
              role="img"
              aria-label="Last GPS position relative to the numbered stops, not to scale"
            >
              <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  vectorEffect="non-scaling-stroke"
                  points={points
                    .slice(0, -1)
                    .map((p) => p.x + "," + p.y)
                    .join(" ")}
                />
              </svg>
              {points.slice(0, -1).map((p, i) => (
                <span key={i} style={{ left: p.x + "%", top: p.y + "%" }}>
                  {i + 1}
                </span>
              ))}
              <b style={{ left: marker.x + "%", top: marker.y + "%" }}>
                <Bus size={20} aria-hidden />
              </b>
            </div>
          )}
          <p>
            <strong>Latest sample</strong> · {ageLabel(location.recordedAt, now)}
            {stale && " · Out of date"}
          </p>
          {!map && <small>Stop positions and last reported GPS point. Not to scale.</small>}
        </>
      ) : (
        <p role="status">{loading ? "Checking location…" : "No position received yet."}</p>
      )}
    </section>
  );
}
