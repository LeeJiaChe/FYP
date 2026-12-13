"use client";

import { useEffect, useState } from "react";
import { Clock, Navigation, AlertCircle } from "lucide-react";

import type { StudentBookingEta } from "../contracts/eta.schemas";
import { etaSourceDisclosure, formatShuttleTime } from "./eta-display";
import { GoogleMapsAttribution } from "./GoogleMapsAttribution";
import { minutesUntil, useEtaDisplayClock } from "./useEtaDisplayClock";

interface StudentBookingEtaCardProps {
  readonly bookingId: string;
  readonly refreshIntervalMs?: number;
}

export function StudentBookingEtaCard({
  bookingId,
  refreshIntervalMs = 60_000,
}: StudentBookingEtaCardProps) {
  const [eta, setEta] = useState<StudentBookingEta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const displayNowMs = useEtaDisplayClock();

  useEffect(() => {
    let cancelled = false;

    async function loadEta() {
      try {
        const response = await fetch(`/api/bookings/${bookingId}/eta`, {
          cache: "no-store",
        });
        if (cancelled) return;
        if (!response.ok) {
          setError("ETA currently unavailable");
          setLoading(false);
          return;
        }
        const data = (await response.json()) as { eta: StudentBookingEta };
        if (cancelled) return;
        setEta(data.eta);
        setError(null);
      } catch {
        if (!cancelled) setError("ETA currently unavailable");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadEta();
    const timer = setInterval(() => void loadEta(), refreshIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [bookingId, refreshIntervalMs]);

  if (loading && !eta) {
    return (
      <div className="student-eta-box student-eta-message" role="status">
        <Clock className="size-4 shrink-0" aria-hidden />
        <span>Calculating arrival time…</span>
      </div>
    );
  }

  if (error || !eta) {
    return <div className="student-eta-box student-eta-message" role="status"><AlertCircle size={16} aria-hidden /> {error ?? "Arrival estimate unavailable"}</div>;
  }

  if (eta.tripStatus === "ARRIVED" || eta.tripStatus === "CANCELLED") {
    return (
      <div className="student-eta-box student-eta-message">
        <AlertCircle className="size-4 shrink-0" aria-hidden />
        <span>{eta.tripStatus === "ARRIVED" ? "Trip completed" : "Trip cancelled"}</span>
      </div>
    );
  }

  if (eta.isPassed) {
    return (
      <div className="student-eta-box student-eta-message is-warning">
        <AlertCircle className="size-4 shrink-0" aria-hidden />
        <span>
          {eta.targetStopRole === "BOARDING"
            ? "Boarding stop has already passed"
            : "Drop-off stop reached"}
        </span>
      </div>
    );
  }

  const isTrafficAware = eta.source === "TRAFFIC_AWARE";
  const targetLabel = eta.targetStopRole === "BOARDING" ? "Boarding at" : "Drop-off at";
  const displayMinutesAway = eta.estimatedArrival
    ? minutesUntil(eta.estimatedArrival, displayNowMs)
    : eta.minutesAway;

  const source = etaSourceDisclosure(eta.source, eta.locationSource, eta.fallbackReason);
  return (
    <div className="student-eta-box">
      <div className="student-eta-heading">
        <span><Navigation size={15} aria-hidden /> {targetLabel} {eta.targetStopName}</span>
        <span className={`badge ${isTrafficAware ? "badge-green" : "badge-blue"}`}>
          {isTrafficAware ? "Traffic-Aware" : "Schedule Estimate"}
        </span>
      </div>

      <div className="student-eta-time">
        <strong>{displayMinutesAway !== null ? `~${displayMinutesAway} min` : "Estimate unavailable"}</strong>
        {eta.estimatedArrival && <span>Expected {formatShuttleTime(eta.estimatedArrival)}</span>}
      </div>

      {source !== "Schedule estimate" && <div className="student-eta-source">
        <span>{source}</span>
        <GoogleMapsAttribution source={eta.source} />
      </div>}
    </div>
  );
}
