"use client";

import {
  ArrowRight,
  Navigation,
  Ticket,
} from "lucide-react";

import RestrictedBanner from "@/components/student/RestrictedBanner";
import { isActiveBoardedJourney, selectStudentEtaBooking } from "@/features/bookings/ui/student-journey-presentation";
import { StudentBookingEtaCard } from "@/features/eta/ui";
import { formatMytDate, formatMytTime, getMytHour } from "@/shared/time/operational-time";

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
  defaultCreditScore: number;
  onPlanJourney: () => void;
  onViewJourneys: () => void;
  onTrackShuttle: (tripId?: string) => void;
  onViewAccount: () => void;
  onOpenReservedPass: (booking: StudentHomeBooking) => void;
}

function greetingForHour(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function formatDeparture(value?: string) {
  if (!value) return null;
  const departure = new Date(value);
  if (Number.isNaN(departure.getTime())) return null;

  return {
    dateTime: value,
    day: formatMytDate(departure, {
      weekday: "short",
      day: "numeric",
      month: "short",
    }),
    time: formatMytTime(departure),
  };
}

export default function StudentHome({
  user,
  bookings,
  bookingsStatus,
  currentTime,
  activeJourneyCount,
  isRestricted,
  defaultCreditScore,
  onPlanJourney,
  onViewJourneys,
  onTrackShuttle,
  onViewAccount,
  onOpenReservedPass,
}: StudentHomeProps) {
  const timeSnapshot = new Date(currentTime);
  const journey = selectStudentEtaBooking(bookings, timeSnapshot.getTime());
  const departure = formatDeparture(journey?.trip?.departureTime);
  const boarded = journey ? isActiveBoardedJourney(journey) : false;
  const score = user?.creditScore ?? defaultCreditScore;

  return (
    <div className="student-home student-overview">
      <header className="student-overview-header">
        <h1>{greetingForHour(getMytHour(timeSnapshot))}, {user?.name?.trim().split(/\s+/)[0] || "Student"}</h1>
        <time dateTime={currentTime}>{formatMytDate(timeSnapshot, { weekday: "long", day: "numeric", month: "long" })}</time>
      </header>
      <RestrictedBanner isBookingRestricted={isRestricted} onViewPenalties={onViewAccount} />

      <section className="student-next-journey" aria-labelledby="student-next-journey-title">
        <div className="student-next-heading">
          <h2 id="student-next-journey-title">{boarded ? "Current journey" : "Next journey"}</h2>
          {journey && <span className="badge badge-blue">{boarded ? "On board" : "Confirmed"}</span>}
        </div>
        {journey ? (
          <>
            <p className="student-next-route">{[journey.boardingStopName, journey.dropOffStopName].filter(Boolean).join(" → ") || journey.trip?.routeName || "Campus shuttle"}</p>
            <div className="student-next-meta">
              {departure && <time dateTime={departure.dateTime}>Scheduled pickup {departure.day}, {departure.time} MYT</time>}
              {journey.seatNumber != null && <span>Seat {journey.seatNumber}</span>}
            </div>
            {journey.id && <section aria-label="Current or next journey arrival estimate"><StudentBookingEtaCard key={journey.checkedInAt ? "dropoff" : "pickup"} bookingId={journey.id} /></section>}
            <button type="button" className="btn-primary student-next-action" onClick={() => boarded ? onTrackShuttle(journey.trip?.id) : onOpenReservedPass(journey)}>
              {boarded ? <Navigation size={18} aria-hidden /> : <Ticket size={18} aria-hidden />}
              {boarded ? "Track this journey" : "Open boarding pass"}
            </button>
          </>
        ) : (
          <>
            <p role="status">{bookingsStatus === "loading" ? "Checking your journeys…" : bookingsStatus === "error" ? "Your next journey is temporarily unavailable." : activeJourneyCount ? "You have an open passenger request." : "No upcoming reservations."}</p>
            <button type="button" className="btn-primary student-next-action" onClick={activeJourneyCount || bookingsStatus === "error" ? onViewJourneys : onPlanJourney}>
              {activeJourneyCount || bookingsStatus === "error" ? "View journeys" : "Find a shuttle"} <ArrowRight size={18} aria-hidden />
            </button>
          </>
        )}
      </section>

      <section className="student-home-links" aria-label="Journey tools">
        {journey && <button type="button" onClick={onPlanJourney}><span>Book another journey</span><ArrowRight size={17} aria-hidden /></button>}
        <button type="button" onClick={onViewJourneys}><span>My journeys</span><small>{activeJourneyCount ? `${activeJourneyCount} active` : "View history"}</small><ArrowRight size={17} aria-hidden /></button>
        <button type="button" onClick={() => onTrackShuttle()}><span>Track shuttle</span><ArrowRight size={17} aria-hidden /></button>
        <button type="button" onClick={onViewAccount}><span>Passenger credit</span><small>{score} / 100</small><ArrowRight size={17} aria-hidden /></button>
      </section>
    </div>
  );
}
