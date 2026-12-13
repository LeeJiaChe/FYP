"use client";

import { DoorOpen, Navigation, Ticket, QrCode, RefreshCw } from "lucide-react";

import { StudentBookingEtaCard } from "@/features/eta/ui";
import { formatMytDate, formatMytDateTime, formatMytTime } from "@/shared/time/operational-time";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";
import { classifyStudentJourney, shouldShowStudentJourneyEta } from "./student-journey-presentation";

interface Props {
  myBookings: any[];
  waitlistEntries: any[];
  walkInIntents: any[];
  bookingsStatus: "loading" | "ready" | "error";
  walkInsStatus: "loading" | "ready" | "error";
  onRefresh: () => void;
  onBrowseTrips: () => void;
  onOpenQR: (booking: any) => void;
  onOpenWalkInQR: (intent: any) => void;
  onOpenAlightingQR: (kind: "RESERVED" | "WALK_IN", record: any) => void;
  onTrackTrip: (trip: any) => void;
  onCancelBooking: (id: string) => void;
  onLeaveWaitlist: (id: string) => void;
}

const labels: Record<string, string> = {
  CONFIRMED: "Seat confirmed",
  PENDING: "Show your pass to request standing room",
  REJECTED_FULL: "No standing room",
  WAITING: "In the queue",
  PROMOTED: "Seat assigned",
  EXPIRED: "Request expired",
  BOARDED: "On board",
  NO_SHOW: "Missed ride",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
  INTERRUPTED: "Service interrupted",
};
function journeyLabel(status: string) {
  return labels[status] ?? status.replaceAll("_", " ").toLowerCase();
}

const outcomeDescriptions: Record<string, string> = {
  SERVICE_INTERRUPTED: "The shuttle stopped running before the end of this trip.",
  SERVICE_CANCELLED: "The operator cancelled this service.",
  PASSENGER_CANCELLED: "You cancelled this request.",
  JOURNEY_REPLACED: "Another journey replaced this request.",
  WALK_IN_BOARDED: "You boarded as a standing passenger.",
  STOP_DEPARTED: "The shuttle left your pickup stop.",
  FINAL_CAPACITY_REJECTION: "There was no standing room when the shuttle left.",
  LATE_PROMOTION_EXEMPT: "No credit was deducted because your seat became available late.",
  OPERATOR_ERROR_CORRECTED: "Staff corrected this attendance record.",
  RESERVATION_CONFIRMED: "You received a reservation instead.",
  ENTITLEMENT_CONFIRMED: "You already had a place on this service.",
};

function outcomeDescription(reason: string) {
  return outcomeDescriptions[reason] ?? reason.replaceAll("_", " ").toLowerCase();
}

function requestStyle(status: string) {
  if (status === "BOARDED" || status === "PROMOTED") return "is-confirmed";
  if (["CANCELLED", "REJECTED_FULL", "INTERRUPTED"].includes(status)) return "is-cancelled";
  if (status === "COMPLETED" || status === "EXPIRED") return "is-historical";
  return "is-waitlist";
}

export default function MyBookingsTab(props: Props) {
  const { myBookings, waitlistEntries, walkInIntents } = props;
  const now = useOperationalClock();
  const activeBoarded = myBookings.filter(
    (booking) => classifyStudentJourney(booking, now) === "ACTIVE_BOARDED",
  );
  const future = myBookings
    .filter((booking) => classifyStudentJourney(booking, now) === "UPCOMING")
    .sort((a, b) => new Date(a.trip.departureTime).getTime() - new Date(b.trip.departureTime).getTime());
  const upcoming = [...activeBoarded, ...future];
  const past = myBookings.filter((booking) => classifyStudentJourney(booking, now) === "PAST");
  // Attach a promotion only to its exact booking, even after cancellation or completion.
  const promotions = new Map(
    waitlistEntries
      .filter((entry) => entry.status === "PROMOTED" && entry.promotedBookingId)
      .map((entry) => [entry.promotedBookingId, entry]),
  );
  const requests = waitlistEntries.filter(
    (entry) =>
      entry.status !== "PROMOTED" || !myBookings.some((booking) => booking.id === entry.promotedBookingId),
  );
  const empty = myBookings.length === 0 && waitlistEntries.length === 0 && walkInIntents.length === 0;
  const loading = props.bookingsStatus === "loading" || props.walkInsStatus === "loading";
  const failed = props.bookingsStatus === "error" || props.walkInsStatus === "error";

  function bookingRow(booking: any, focal = false) {
    const promotion = promotions.get(booking.id);
    const historical = classifyStudentJourney(booking, now) === "PAST";
    const stateClass = ["CANCELLED", "NO_SHOW", "INTERRUPTED"].includes(booking.status)
      ? "is-cancelled"
      : historical
        ? "is-historical"
        : "is-confirmed";
    return (
      <article key={booking.id} className={`journey-row ${stateClass} ${focal ? "focal" : ""}`}>
        <div className="journey-time">
          <time>{formatMytTime(booking.trip.departureTime)}</time>
          <span>{formatMytDate(booking.trip.departureTime, { day: "numeric", month: "short" })}</span>
        </div>
        <div className="journey-main">
          <span className={`journey-status ${stateClass}`}>
            {booking.status === "CONFIRMED" && booking.checkedInAt
              ? "On board"
              : booking.status === "CONFIRMED" && booking.boardingStartedAt
                ? "Boarding now"
                : journeyLabel(booking.status)}
          </span>
          <h3>
            {booking.boardingStopName} → {booking.dropOffStopName}
          </h3>
          <p>
            {booking.trip.routeName} · Seat {booking.seatNumber} · {booking.trip.busPlateNumber}
          </p>
          {promotion && (
            <details className="promotion">
              <summary>Waitlist · Seat assigned</summary>
              <small>Joined {formatMytDateTime(promotion.queuedAt)} MYT</small>
              {promotion.promotedAt && <small>Assigned {formatMytDateTime(promotion.promotedAt)} MYT</small>}
              <small>This request became the reservation above.</small>
            </details>
          )}
          {booking.outcomeReason && <small>{outcomeDescription(booking.outcomeReason)}</small>}
          {booking.checkedInAt && (
            <small>
              {booking.checkInMethod === "MANUAL"
                ? "The driver checked your ID at boarding."
                : booking.checkInMethod === "QR"
                  ? "Boarded via QR"
                  : "Boarding recorded"}
            </small>
          )}
          {booking.actualAlightedAt && (
            <small>
              {booking.alightingMethod === "AUTO_PLANNED_STOP"
                ? "Completed automatically at the planned stop"
                : booking.alightingMethod === "MANUAL"
                  ? "The driver recorded your exit."
                  : booking.alightingMethod === "QR"
                    ? "Alighted via QR"
                    : "Exit recorded"}
            </small>
          )}
          {focal &&
            (!booking.boardingStartedAt || booking.checkedInAt) &&
            shouldShowStudentJourneyEta(booking, now) && (
              <div className="my-2">
                <StudentBookingEtaCard
                  key={booking.checkedInAt ? "dropoff" : "pickup"}
                  bookingId={booking.id}
                />
              </div>
            )}
        </div>
        <div className="journey-actions">
          {booking.status === "CONFIRMED" && !booking.checkedInAt && (
            <button onClick={() => props.onOpenQR(booking)} className="btn-primary">
              {booking.boardingStartedAt ? (
                <>
                  <QrCode aria-hidden className="size-4" /> Reserved Pass
                </>
              ) : (
                <>
                  <Ticket aria-hidden className="size-4" /> View reservation
                </>
              )}
            </button>
          )}
          {booking.status === "CONFIRMED" && booking.checkedInAt && !booking.actualAlightedAt && (
            <button onClick={() => props.onOpenAlightingQR("RESERVED", booking)} className="btn-primary">
              <DoorOpen aria-hidden className="size-4" /> Exit Pass
            </button>
          )}
          {!historical && (
            <button onClick={() => props.onTrackTrip(booking.trip)} className="btn-ghost">
              <Navigation aria-hidden className="size-3.5" /> Track bus
            </button>
          )}
          {booking.status === "CONFIRMED" &&
            !booking.checkedInAt &&
            !booking.boardingStartedAt &&
            !booking.actualBoardingStopDeparture && (
              <button onClick={() => props.onCancelBooking(booking.id)} className="btn-ghost danger">
                Cancel
              </button>
            )}
        </div>
      </article>
    );
  }

  return (
    <div className="journeys-view animate-fade-in">
      <header>
        <div>
          <h1 className="section-title">My journeys</h1>
        </div>
        <button onClick={props.onRefresh} className="btn-ghost">
          <RefreshCw aria-hidden className="size-4" /> Refresh
        </button>
      </header>
      {loading && <p role="status">Loading journeys…</p>}
      {failed && <p role="alert">Some journey details are unavailable. Use Refresh to try again.</p>}
      {empty ? (
        !loading &&
        !failed && (
          <div className="journey-empty">
            <div className="empty-stop" aria-hidden />
            <strong>No journeys yet</strong>
            <p>Your reservations, passes and past rides will appear here.</p>
            <button onClick={props.onBrowseTrips} className="btn-primary">
              Book a shuttle
            </button>
          </div>
        )
      ) : (
        <div className="journey-sections">
          {upcoming.length > 0 && (
            <section>
              <h2>
                {activeBoarded.length > 0 ? "On board & upcoming" : "Upcoming"} <span>{upcoming.length}</span>
              </h2>
              <div>{upcoming.map((booking, index) => bookingRow(booking, index === 0))}</div>
            </section>
          )}
          {(requests.length > 0 || walkInIntents.length > 0) && (
            <section>
              <h2>
                Standing &amp; waitlist <span>{requests.length + walkInIntents.length}</span>
              </h2>
              <div>
                {walkInIntents.map((intent) => (
                  <article key={intent.id} className="journey-row alternative is-waitlist">
                    <div className="journey-main">
                      <span
                        className={`journey-status ${requestStyle(intent.journey?.status ?? intent.status)}`}
                      >
                        Standing · {journeyLabel(intent.journey?.status ?? intent.status)}
                      </span>
                      <h3>
                        {intent.boardingStopName} → {intent.dropOffStopName}
                      </h3>
                      <p>{intent.trip.routeName}</p>
                      {intent.outcomeReason && <small>{outcomeDescription(intent.outcomeReason)}</small>}
                      {(intent.status === "PENDING" ||
                        (intent.status === "REJECTED_FULL" && !intent.outcomeReason)) && (
                        <small className="warning-copy">
                          Boarding not guaranteed. Standing capacity is checked when the Driver verifies the
                          pass.
                        </small>
                      )}
                    </div>
                    <div className="journey-actions">
                      {(intent.status === "PENDING" ||
                        (intent.status === "REJECTED_FULL" && !intent.outcomeReason)) && (
                        <button onClick={() => props.onOpenWalkInQR(intent)} className="btn-primary">
                          <QrCode aria-hidden className="size-4" />{" "}
                          {intent.status === "REJECTED_FULL" ? "Retry Walk-in Pass" : "Walk-in Pass"}
                        </button>
                      )}
                      {intent.journey?.status === "BOARDED" && !intent.journey.actualAlightedAt && (
                        <button
                          onClick={() =>
                            props.onOpenAlightingQR("WALK_IN", { ...intent, id: intent.journey.id })
                          }
                          className="btn-primary"
                        >
                          <DoorOpen aria-hidden className="size-4" /> Exit Pass
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {requests.map((entry) => (
                  <article key={entry.id} className="journey-row alternative is-waitlist">
                    <div className="journey-main">
                      <span className={`journey-status ${requestStyle(entry.status)}`}>
                        Waitlist · {journeyLabel(entry.status)}
                      </span>
                      <h3>
                        {entry.boardingStopName} → {entry.dropOffStopName}
                      </h3>
                      <p>
                        {entry.trip.routeName} · {formatMytDateTime(entry.trip.departureTime)} MYT
                      </p>
                      <small>Joined {formatMytDateTime(entry.queuedAt)} MYT</small>
                      {entry.outcomeReason && <small>{outcomeDescription(entry.outcomeReason)}</small>}
                      {entry.status === "PROMOTED" && (
                        <small>Promotion history only. Refresh to see the linked reservation.</small>
                      )}
                      {entry.status === "WAITING" && (
                        <>
                          <p role="status">Queue position: #{entry.queuePosition} for this trip</p>
                          <small className="warning-copy">
                            Seats go to the earliest request they can serve for the complete journey.
                          </small>
                        </>
                      )}
                    </div>
                    {entry.status === "WAITING" && (
                      <div className="journey-actions">
                        <button onClick={() => props.onLeaveWaitlist(entry.id)} className="btn-ghost danger">
                          Leave waitlist
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
          {past.length > 0 && (
            <section>
              <h2>
                Past <span>{past.length}</span>
              </h2>
              <div>{past.map((booking) => bookingRow(booking))}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
