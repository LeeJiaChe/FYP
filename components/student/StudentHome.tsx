"use client";

import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Navigation,
  QrCode,
  Ticket,
  RefreshCw,
  Search,
} from "lucide-react";
import { useState } from "react";
import type { TripListItem } from "@/features/trips/public";
import RestrictedBanner from "@/components/student/RestrictedBanner";
import {
  isActiveBoardedJourney,
  selectStudentEtaBooking,
} from "@/features/bookings/ui/student-journey-presentation";
import { StudentBookingEtaCard } from "@/features/eta/ui";
import { formatMytDate, formatMytTime, toMytServiceDateKey } from "@/shared/time/operational-time";

interface StudentHomeUser {
  name?: string | null;
  creditScore?: number | null;
}

interface StudentHomeBooking {
  id?: string;
  status: string;
  checkedInAt?: string | null;
  actualAlightedAt?: string | null;
  actualBoardingStopDeparture?: string | null;
  boardingStartedAt?: string | null;
  seatNumber?: number;
  boardingStopName?: string;
  dropOffStopName?: string;
  trip?: {
    id?: string;
    departureTime?: string;
    status?: string;
    routeName?: string;
    route?: { name?: string };
  };
}

interface StudentHomeProps {
  user: StudentHomeUser | null;
  bookings: StudentHomeBooking[];
  bookingsStatus: "loading" | "ready" | "error";
  currentTime: string;
  activeJourneyCount: number;
  isRestricted: boolean;
  trips: TripListItem[];
  loading: boolean;
  failed: boolean;
  onRefresh: () => void;
  onPlanJourney: (trip?: TripListItem) => void;
  onViewJourneys: () => void;
  onTrackShuttle: (tripId?: string) => void;
  onViewAccount: () => void;
  onOpenReservedPass: (booking: StudentHomeBooking) => void;
}

export default function StudentHome({
  user,
  bookings,
  bookingsStatus,
  currentTime,
  activeJourneyCount,
  isRestricted,
  trips,
  loading,
  failed,
  onRefresh,
  onPlanJourney,
  onViewJourneys,
  onTrackShuttle,
  onViewAccount,
  onOpenReservedPass,
}: StudentHomeProps) {
  const timeSnapshot = new Date(currentTime);
  const journey = selectStudentEtaBooking(bookings, timeSnapshot.getTime());
  const [filter, setFilter] = useState("All");
  const boarded = journey && isActiveBoardedJourney(journey);
  const departure = journey?.trip?.departureTime;
  const day = toMytServiceDateKey(timeSnapshot);
  const services = trips
    .filter(
      (t) =>
        t.tripStops &&
        t.tripStops.length > 1 &&
        (t.status === "BOARDING" || t.status === "DEPARTED" || t.status === "NOT_STARTED"),
    )
    .sort((a, b) => Date.parse(a.departureTime) - Date.parse(b.departureTime));
  const upcoming = services.filter(
    (t) => t.status === "NOT_STARTED" && Date.parse(t.departureTime) >= +timeSnapshot,
  );
  const running = services.find((t) => t.status === "BOARDING" || t.status === "DEPARTED");
  const visible = upcoming.filter(
    (t) => filter === "All" || t.direction === (filter === "To campus" ? "INBOUND" : "OUTBOUND"),
  );
  const dateLabel = (value: string) =>
    toMytServiceDateKey(value) === day ? "Today" : formatMytDate(value, { day: "numeric", month: "short" });

  return (
    <div className="commute">
      <div className="commute-start">
        <RestrictedBanner isBookingRestricted={isRestricted} onViewPenalties={onViewAccount} />
        {journey ? (
          <section className="ride-ticket">
            <div className="ride-title">
              <h1>{boarded ? "On board" : journey.boardingStartedAt ? "Boarding now" : "Next journey"}</h1>
              <b>Seat {journey.seatNumber}</b>
            </div>
            {departure && (
              <p>
                {dateLabel(departure)} · {formatMytTime(departure)} MYT pickup
              </p>
            )}
            <div className="ride-pair">
              <span>{journey.boardingStopName}</span>
              <span>{journey.dropOffStopName}</span>
            </div>
            {journey.id && (boarded || !journey.boardingStartedAt) && (
              <section aria-label="Current or next journey arrival estimate">
                <StudentBookingEtaCard key={journey.id + boarded} bookingId={journey.id} />
              </section>
            )}
            <div className="ride-buttons">
              {!boarded && (
                <button className="btn-primary" onClick={() => onOpenReservedPass(journey)}>
                  {journey.boardingStartedAt ? (
                    <>
                      <QrCode size={20} aria-hidden />
                      Open boarding pass
                    </>
                  ) : (
                    <>
                      <Ticket size={20} aria-hidden />
                      View reservation
                    </>
                  )}
                </button>
              )}
              <button
                className={boarded ? "btn-primary" : "btn-secondary"}
                onClick={() => onTrackShuttle(journey.trip?.id)}
              >
                <Navigation size={18} aria-hidden />
                {boarded ? "Track this journey" : "Track bus"}
              </button>
            </div>
            {!boarded && !journey.boardingStartedAt && (
              <small className="qr-window">Your QR code appears when boarding opens at your stop.</small>
            )}
          </section>
        ) : (
          <>
            <h1 className="sr-only">Plan a shuttle journey{user?.name && " for " + user.name}</h1>
            <div className="campus-art" />
            <button className="plan-launch" onClick={() => onPlanJourney()}>
              <Search aria-hidden /> Where to? <ArrowRight aria-hidden />
            </button>
            {bookingsStatus === "loading" && <p role="status">Checking journeys…</p>}
          </>
        )}
        {(activeJourneyCount > (journey ? 1 : 0) || bookingsStatus === "error") && (
          <button className="request-link" onClick={onViewJourneys}>
            {bookingsStatus === "error"
              ? "Couldn’t load journeys. Review or retry"
              : "View all journeys and requests"}{" "}
            <ChevronRight size={18} aria-hidden />
          </button>
        )}
        {running && !failed && !journey && (
          <button className="running-bus" onClick={() => onTrackShuttle(running.id)}>
            <Navigation size={20} aria-hidden />
            <span>
              <strong>
                {running.status === "BOARDING" ? "Boarding" : "In service"}
                {running.expectedDelayMinutes ? " · +" + running.expectedDelayMinutes + " min" : ""}
              </strong>
              {running.routeName}
            </span>
            <ArrowUpRight size={18} aria-hidden />
          </button>
        )}
      </div>
      <section className="coming-up">
        <header>
          <div>
            <h2>Scheduled departures</h2>
            <p>Malaysia time (MYT)</p>
          </div>
          <button aria-label="Refresh departures" onClick={onRefresh}>
            <RefreshCw size={18} aria-hidden />
          </button>
        </header>
        {failed ? (
          <p role="alert">Departures unavailable. Refresh to try again.</p>
        ) : !upcoming.length ? (
          <div className="quiet-state" role="status">
            {loading ? (
              "Checking departures…"
            ) : (
              <>
                <strong>No upcoming departures</strong>
                <p>Check back for the next timetable or browse stops.</p>
                <button className="btn-secondary" onClick={() => onPlanJourney()}>
                  Browse stops
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="directions">
              {["All", "From campus", "To campus"].map((label) => (
                <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="service-list">
              {visible.slice(0, 6).map((t) => (
                <button key={t.id} onClick={() => onPlanJourney(t)}>
                  <time dateTime={t.departureTime}>
                    {formatMytTime(t.departureTime)}
                    <small>{dateLabel(t.departureTime)}</small>
                  </time>
                  <span>
                    <strong>{t.tripStops?.at(-1)?.stopName}</strong>
                    <small>Board at {t.tripStops?.[0]?.stopName}</small>
                    <span className="direction-copy">
                      {t.direction === "INBOUND"
                        ? "To campus"
                        : t.direction === "OUTBOUND"
                          ? "From campus"
                          : "Scheduled"}
                      {t.serviceState === "SERVICE_UNCONFIRMED"
                        ? " · Unconfirmed"
                        : t.serviceState === "AWAITING_STAFFING"
                          ? " · Awaiting driver"
                          : t.tripStops?.[0]?.bookingEligibility?.reason === "BOOKING_NOT_OPEN"
                            ? " · Booking opens later"
                            : null}
                    </span>
                    {!!t.expectedDelayMinutes && <small>Expected delay · {t.expectedDelayMinutes} min</small>}
                  </span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              ))}
              {!visible.length && <p>No scheduled departures in this direction.</p>}
            </div>
            <button className="request-link" onClick={() => onPlanJourney()}>
              Explore all routes <ArrowRight size={17} aria-hidden />
            </button>
          </>
        )}
      </section>
    </div>
  );
}
