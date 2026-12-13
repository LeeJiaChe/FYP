"use client";

import { useTripRealtime } from "@/features/realtime/ui";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import Navbar from "@/components/Navbar";
import Modal from "@/components/Modal";
import MotionSurface from "@/components/MotionSurface";
import ConfirmModal from "@/components/ConfirmModal";
import type { SeatItem } from "@/components/SeatGrid";
import { DynamicQRModal, type DynamicPassDescriptor } from "@/features/boarding/ui";
import { PenaltyAppealModal, PenaltiesTab } from "@/features/penalties/ui";
import StudentHome from "@/components/student/StudentHome";
import TripsTab, { eligibilityMessage } from "@/features/bookings/ui/TripsTab";
import MyBookingsTab from "@/features/bookings/ui/MyBookingsTab";
import { TrackBusTab } from "@/features/location/ui";
import { useCurrentUser } from "@/features/identity/ui";
import { useTrips } from "@/features/trips/ui";
import { productPolicy } from "@/shared/config/policies";
import type { CurrentUser } from "@/shared/ui/current-user";
import { formatMytDate,formatMytTime } from "@/shared/time/operational-time";
import { useAuthoritativeRefresh } from "@/shared/ui/useAuthoritativeRefresh";
import { selectStudentEtaBooking } from "./student-journey-presentation";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";

import { AlertCircle, Bus, CheckCircle2, Home, Navigation, Ticket, UserRound } from "lucide-react";

type StudentView = "home" | "book" | "journeys" | "track" | "account";
type TripInvalidationHandler = Parameters<typeof useTripRealtime>[1];

function StudentTripSubscription({ tripId, onInvalidate }: {
  tripId: string;
  onInvalidate: TripInvalidationHandler;
}) {
  useTripRealtime(tripId, onInvalidate);
  return null;
}

export default function StudentPortal({ initialUser, initialTime, initialView = "home", demoMode }: { initialUser: CurrentUser; initialTime: string; initialView?: StudentView; demoMode: boolean }) {
  const operationalNow = useOperationalClock(30_000, Date.parse(initialTime));
  const [activeTab, selectTab] = useState<StudentView>(initialView);
  const scrollViewportRef = useRef<HTMLElement>(null);
  const { user, fetchUser } = useCurrentUser(initialUser);

  // Trips state
  const [routes, setRoutes] = useState<any[]>([]);
  const { trips, loadingTrips, tripsFailed, fetchTrips } = useTrips();
  const [shortcut, setShortcut] = useState<(typeof trips)[number]>();

  function setActiveTab(next: StudentView, service?: (typeof trips)[number]) {
    if (next === "book") setShortcut(service);
    if (["book", "track", "home"].includes(next)) void fetchTrips();
    selectTab(next);
  }

  // Seat booking modal state
  const [selectedTrip, setSelectedTrip] = useState<any>(null);
  const [selectedJourney, setSelectedJourney] = useState<{
    boardingTripStopId: string;
    dropOffTripStopId: string;
    boardingStopName: string;
    dropOffStopName: string;
    boardingPlannedDeparture: string;
  } | null>(null);
  const [tripSeats, setTripSeats] = useState<SeatItem[]>([]);
  const availabilityRequest = useRef(0);
  const [selectedEligibility, setSelectedEligibility] = useState<any>(null);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingConfirmation, setBookingConfirmation] = useState<any>(null);

  // My Bookings state
  const [myBookings, setMyBookings] = useState<any[]>([]);
  const [myWaitlist, setMyWaitlist] = useState<any[]>([]);
  const reservationsRequest = useRef(0);
  const [myWalkIns, setMyWalkIns] = useState<any[]>([]);
  const [bookingsStatus, setBookingsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [walkInsStatus, setWalkInsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [activePass, setActivePass] = useState<DynamicPassDescriptor | null>(null);

  // Tracked trip for real-time location
  const [trackedTrip, setTrackedTrip] = useState<any>(null);

  // Penalties state
  const [penalties, setPenalties] = useState<any[]>([]);
  const [credit, setCredit] = useState<{ score: number; nextRecoveryAt: string | null; history: { id: string; reason: string; points: number; balance: number; occurredAt: string }[] } | null>(null);
  const [appealPenalty, setAppealPenalty] = useState<any>(null);

  useLayoutEffect(() => {
    const scrollViewport = scrollViewportRef.current;
    if (window.matchMedia("(max-width: 767px)").matches && scrollViewport) {
      scrollViewport.scrollTo({ top: 0, left: 0, behavior: "auto" });
      return;
    }
    const root = document.documentElement;
    const previousScrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    root.style.scrollBehavior = previousScrollBehavior;
  }, [activeTab]);

  useEffect(() => {
    fetchRoutes();
    fetchBookings();
    fetchWalkIns();
    fetchPenalties();
  }, []);

  useEffect(() => {
    if (!selectedTrip) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedTrip(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedTrip]);

  useAuthoritativeRefresh(() => {
    if (activeTab === "account" || activeTab === "home") void fetchPenalties();
    if (activePass || ["home", "journeys", "track"].includes(activeTab)) { void fetchBookings(); void fetchWalkIns(); }
    if (["home", "book", "track"].includes(activeTab)) void fetchTrips();
  }, 15_000);

  const trackedReservation = selectStudentEtaBooking(
    trackedTrip ? myBookings.filter((booking) => booking.trip.id === trackedTrip.id) : myBookings,
    operationalNow,
  );

  const subscribedTripIds = new Set<string>([
    ...myBookings.filter((booking) => booking.status === "CONFIRMED").map((booking) => booking.trip.id),
    ...myWalkIns.filter((intent) => intent.status === "PENDING" || (intent.status === "REJECTED_FULL" && !intent.outcomeReason)).map((intent) => intent.trip.id),
    ...myWaitlist.filter((entry) => entry.status === "WAITING").map((entry) => entry.trip.id),
  ]);
  if (selectedTrip) subscribedTripIds.add(selectedTrip.id);

  function handleTripInvalidation(tripId: string, ...invalidation: Parameters<TripInvalidationHandler>) {
    const [event, reason] = invalidation;
    if (event === "location.changed") return;
    if (event === "trip.changed" || event === "connect" || reason === "NO_SHOW_RECONCILED") {
      void fetchUser();
      void fetchPenalties();
      void fetchTrips();
    }
    void fetchBookings();
    void fetchWalkIns();
    if (selectedTrip?.id === tripId && selectedJourney) {
      void openSeatBookingModal(
        tripId,
        selectedJourney.boardingTripStopId,
        selectedJourney.dropOffTripStopId,
        true,
      );
    }
  }

  async function fetchRoutes() {
    try {
      const res = await fetch("/api/routes");
      if (res.ok) {
        const data = await res.json();
        setRoutes(data.routes || []);
      }
    } catch (err: any) { toast.error(err.message || "An error occurred"); }
  }

  async function fetchBookings() {
    const request = ++reservationsRequest.current;
    try {
      const res = await fetch("/api/bookings/mine");
      if (request !== reservationsRequest.current) return;
      if (res.ok) {
        const data = await res.json();
        if (request !== reservationsRequest.current) return;
        setMyBookings(data.bookings || []);
        setMyWaitlist(data.waitlist || []);
        setBookingsStatus("ready");
      } else {
        setBookingsStatus("error");
      }
    } catch (err: any) {
      if (request !== reservationsRequest.current) return;
      setBookingsStatus("error");
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchWalkIns() {
    try {
      const response = await fetch("/api/walk-ins");
      if (response.ok) {
        const data = await response.json();
        setMyWalkIns(data.intents || []);
        setWalkInsStatus("ready");
      } else {
        setWalkInsStatus("error");
      }
    } catch (error: any) {
      setWalkInsStatus("error");
      toast.error(error.message || "Unable to load Walk-in Passes");
    }
  }

  // Admission happens on another device. Keep a pass through transient
  // read failures, but retire it when a refreshed record changes state.
  function passHasEnded(pass: DynamicPassDescriptor) {
    const booking = myBookings.find((row) => row.id === pass.recordId);
    if (pass.purpose === "Reserved Boarding") {
      return booking && (booking.status !== "CONFIRMED" || booking.checkedInAt);
    }
    if (pass.purpose === "Walk-in Boarding") {
      const intent = myWalkIns.find((row) => row.id === pass.recordId);
      return intent && intent.status !== "PENDING" &&
        (intent.status !== "REJECTED_FULL" || intent.outcomeReason);
    }
    const ride = booking ?? myWalkIns.find((row) => row.journey?.id === pass.recordId)?.journey;
    return ride && (ride.actualAlightedAt || !["CONFIRMED", "BOARDED"].includes(ride.status));
  }

  if (activePass && passHasEnded(activePass)) {
    setActivePass(null);
    setActiveTab("journeys");
  }

  function openReservedPass(booking: any) {
    setActivePass({
      recordId: booking.id,
      endpoint: `/api/bookings/${booking.id}/qr-token`,
      title: "Reserved Boarding Pass",
      purpose: "Reserved Boarding",
      routeName: booking.trip.routeName,
      journey: `${booking.boardingStopName} → ${booking.dropOffStopName}`,
      seatNumber: booking.seatNumber,
    });
  }

  function openWalkInPass(intent: any) {
    setActivePass({
      recordId: intent.id,
      endpoint: `/api/walk-ins/${intent.id}/pass`,
      title: "Walk-in Boarding Pass",
      purpose: "Walk-in Boarding",
      routeName: intent.trip.routeName,
      journey: `${intent.boardingStopName} → ${intent.dropOffStopName}`,
      warning: "The driver checks space when scanning.",
    });
  }

  function openAlightingPass(kind: "RESERVED" | "WALK_IN", record: any) {
    setActivePass({
      recordId: record.id,
      seatNumber: record.seatNumber,
      endpoint: "/api/passes/alighting",
      requestBody: { kind, recordId: record.id },
      title: "Exit / Alighting Pass",
      purpose: "Alighting",
      routeName: record.trip.routeName,
      journey: `${record.boardingStopName} → ${record.dropOffStopName}`,
    });
  }

  async function fetchPenalties() {
    try {
      const res = await fetch("/api/penalties/mine");
      if (res.ok) {
        const data = await res.json();
        setPenalties(data.penalties || []);
        setCredit({ score: data.userCreditScore, nextRecoveryAt: data.nextRecoveryAt, history: data.creditHistory ?? [] });
      }
    } catch (err: any) { toast.error(err.message || "An error occurred"); }
  }

  async function openSeatBookingModal(
    tripId: string,
    boardingTripStopId?: string,
    dropOffTripStopId?: string,
    refresh = false,
  ) {
    if (!boardingTripStopId || !dropOffTripStopId) {
      toast.error("Select a From and To stop before checking seats");
      return;
    }
    if (!refresh) {
      setBookingError(null);
    }
    const request = ++availabilityRequest.current;
    try {
      const params = new URLSearchParams({
        tripId,
        boardingTripStopId,
        dropOffTripStopId,
      });
      const res = await fetch(`/api/bookings/availability?${params}`);
      const data = await res.json();
      if (request !== availabilityRequest.current) return;
      if (res.ok) {
        const trip = trips.find((candidate) => candidate.id === tripId);
        if (!refresh) {
          setSelectedTrip(trip);
          setSelectedJourney(data.availability.journey);
        }
        const seats = data.availability.seatMap as SeatItem[];
        const eligibility = data.availability.bookingEligibility;
        setSelectedEligibility(eligibility);
        setTripSeats(seats);
      } else {
        toast.error(typeof data.error === "string" ? data.error : data.error?.message || "Unable to check journey seats");
      }
    } catch (err: any) { toast.error(err.message || "An error occurred"); }
  }

  async function handleConfirmBooking() {
    if (!selectedTrip) return;
    setBookingLoading(true);
    setBookingError(null);

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId: selectedTrip.id,
          boardingTripStopId: selectedJourney?.boardingTripStopId,
          dropOffTripStopId: selectedJourney?.dropOffTripStopId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setBookingError(typeof data.error === "string" ? data.error : data.error?.message || "Booking failed");
        setBookingLoading(false);
        return;
      }

      setBookingConfirmation({
        id: data.booking.id,
        routeName: selectedTrip.routeName,
        departureTime: selectedTrip.departureTime,
        journey: selectedJourney,
        seatNumber: data.booking.seatNumber,
      });
      setSelectedTrip(null);
      setSelectedEligibility(null);
      await Promise.all([fetchBookings(), fetchTrips()]);
      setActiveTab("journeys");
      toast.success("Reserved seat confirmed");
    } catch {
      setBookingError("Network error completing booking");
    } finally {
      setBookingLoading(false);
    }
  }

  async function handleJoinWaitlist() {
    if (!selectedTrip || !selectedJourney) return;
    setBookingLoading(true);
    setBookingError(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId: selectedTrip.id,
          boardingTripStopId: selectedJourney.boardingTripStopId,
          dropOffTripStopId: selectedJourney.dropOffTripStopId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookingError(data.error?.message || "Unable to join waitlist");
        return;
      }
      setSelectedTrip(null);
      setSelectedEligibility(null);
      await fetchBookings();
      setActiveTab("journeys");
      toast.success("Added to the journey waitlist");
    } catch {
      setBookingError("Network error joining waitlist");
    } finally {
      setBookingLoading(false);
    }
  }

  async function handleGenerateWalkInPass() {
    if (!selectedTrip || !selectedJourney) return;
    setBookingLoading(true);
    setBookingError(null);
    try {
      const response = await fetch("/api/walk-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId: selectedTrip.id,
          boardingTripStopId: selectedJourney.boardingTripStopId,
          dropOffTripStopId: selectedJourney.dropOffTripStopId,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setBookingError(data.error?.message || "Unable to create Walk-in Pass");
        return;
      }
      const intent = {
        ...data,
        boardingStopName: selectedJourney.boardingStopName,
        dropOffStopName: selectedJourney.dropOffStopName,
        trip: { routeName: selectedTrip.routeName },
      };
      setSelectedTrip(null);
      setSelectedEligibility(null);
      await fetchWalkIns();
      openWalkInPass(intent);
    } catch {
      setBookingError("Network error generating Walk-in Pass");
    } finally {
      setBookingLoading(false);
    }
  }

  async function handleLeaveWaitlist(entryId: string) {
    const res = await fetch(`/api/waitlist/${entryId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(typeof data.error === "string" ? data.error : data.error?.message || "Unable to leave waitlist");
      return;
    }
    toast.success("Waitlist request cancelled");
    fetchBookings();
  }

    async function handleCancelBooking(bookingId: string) {
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "PATCH",
      });
      if (res.ok) {
        toast.success("Booking cancelled successfully");
        fetchBookings();
        fetchTrips();
      } else {
        const data = await res.json();
        toast.error(typeof data.error === "string" ? data.error : data.error?.message || "Failed to cancel booking");
      }
    } catch (err: any) { toast.error(err.message || "Network error"); }
  }

  const activeBookingsCount = myBookings.filter(
    (b) => b.status === "CONFIRMED"
  ).length + myWalkIns.filter((i) => i.status === "PENDING" || (i.status === "REJECTED_FULL" && !i.outcomeReason) || i.journey?.status === "BOARDED").length + myWaitlist.filter((entry) => entry.status === "WAITING").length;
  const reviewDestination = selectedTrip?.tripStops?.find((stop: {id:string}) => stop.id === selectedJourney?.dropOffTripStopId);
  const availableSeatCount = tripSeats.filter((seat) => seat.status === "AVAILABLE").length;
  const isRestricted =
    (credit?.score ?? user?.creditScore ?? productPolicy.initialCredit) <
    productPolicy.bookingRestrictionBelowCredit;
  const studentNavigation = [
    { id: "home" as const, label: "Home", mobileLabel: "Home", icon: Home },
    { id: "book" as const, label: "Book Shuttle", mobileLabel: "Book", icon: Bus },
    { id: "journeys" as const, label: "My Journeys", mobileLabel: "Journeys", icon: Ticket, count: activeBookingsCount },
    { id: "track" as const, label: "Track", mobileLabel: "Track", icon: Navigation },
    { id: "account" as const, label: "Account", mobileLabel: "Account", icon: UserRound },
  ];

  return (
    <div className="student-shell">
      <Navbar initialUser={user} />
      <nav className="student-desktop-nav" aria-label="Student navigation">
        {studentNavigation.map(({ id, label, icon: Icon, count }) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined} className={activeTab === id ? "active" : ""}>
            <Icon aria-hidden className="size-4" />{label}
            {count ? <span className="nav-count">{count}</span> : null}
          </button>
        ))}
      </nav>

      <main ref={scrollViewportRef} id="main-content" className="student-content">
        <MotionSurface motionKey={activeTab} disabled={activeTab === "home"}>
        {activeTab === "home" && (
          <StudentHome
            user={user}
            bookings={myBookings}
            bookingsStatus={bookingsStatus}
            currentTime={new Date(operationalNow).toISOString()}
            activeJourneyCount={activeBookingsCount}
            isRestricted={isRestricted}
            trips={trips}
            loading={loadingTrips}
            failed={tripsFailed}
            onRefresh={fetchTrips}
            onPlanJourney={(trip) => setActiveTab("book", trip)}
            onViewJourneys={() => setActiveTab("journeys")}
            onTrackShuttle={(tripId) => {
              if (tripId) setTrackedTrip({ id: tripId });
              setActiveTab("track");
            }}
            onViewAccount={() => setActiveTab("account")}
            onOpenReservedPass={openReservedPass}
          />
        )}

        {activeTab === "book" && (
          <TripsTab
            shortcut={shortcut}
            loading={loadingTrips}
            failed={tripsFailed}
            routes={routes}
            trips={trips}
            isBookingRestricted={
              (user?.creditScore ?? productPolicy.initialCredit) <
              productPolicy.bookingRestrictionBelowCredit
            }
            onRefresh={fetchTrips}
            onOpenSeatModal={openSeatBookingModal}
            onTrackTrip={(t) => {
              setTrackedTrip(t);
              setActiveTab("track");
            }}
          />
        )}

        {activeTab === "journeys" && (
          <div className="space-y-5">
            {bookingConfirmation && myBookings.some((row) => row.id === bookingConfirmation.id && row.status === "CONFIRMED" && !row.checkedInAt) && (
              <section className="booking-success" role="status">
                <CheckCircle2 aria-hidden className="size-6" />
                <div><strong>Seat {bookingConfirmation.seatNumber} confirmed</strong><p>Your QR code appears when boarding opens.</p></div>
                <button type="button" onClick={() => setBookingConfirmation(null)} className="btn-ghost">Dismiss</button>
              </section>
            )}
          <MyBookingsTab
            myBookings={myBookings}
            waitlistEntries={myWaitlist}
            walkInIntents={myWalkIns}
            bookingsStatus={bookingsStatus}
            walkInsStatus={walkInsStatus}
            onRefresh={() => { void fetchBookings(); void fetchWalkIns(); }}
            onBrowseTrips={() => setActiveTab("book")}
            onOpenQR={openReservedPass}
            onOpenWalkInQR={openWalkInPass}
            onOpenAlightingQR={openAlightingPass}
            onTrackTrip={(trip) => {
              setTrackedTrip(trip);
              setActiveTab("track");
            }}
            onCancelBooking={(id) => setConfirmCancelId(id)}
            onLeaveWaitlist={handleLeaveWaitlist}
          />
          </div>
        )}

        {activeTab === "track" && (
          <TrackBusTab
            loading={loadingTrips}
            failed={tripsFailed}
            reservation={trackedReservation}
            key={trackedReservation?.checkedInAt ? "dropoff" : "pickup"}
            trips={trips}
            trackedTrip={trackedTrip}
            preferredTripId={trackedReservation?.trip.id}
            bookingId={trackedReservation?.id}
            setTrackedTrip={setTrackedTrip}
            user={user}
            onBrowseTrips={() => setActiveTab("book")}
          />
        )}

        {activeTab === "account" && (
          <PenaltiesTab
            user={user}
            penalties={penalties}
            credit={credit}
            onOpenAppealModal={setAppealPenalty}
          />
        )}
        </MotionSurface>
      </main>

      <nav className="student-mobile-nav" aria-label="Student mobile navigation">
        {studentNavigation.map(({ id, mobileLabel, icon: Icon, count }) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined} className={activeTab === id ? "active" : ""}>
            <span className="relative"><Icon aria-hidden className="size-5" />{count ? <span className="mobile-count">{count}</span> : null}</span><span>{mobileLabel}</span>
          </button>
        ))}
      </nav>

      {[...subscribedTripIds].map((tripId) => (
        <StudentTripSubscription
          key={tripId}
          tripId={tripId}
          onInvalidate={(event, reason) => handleTripInvalidation(tripId, event, reason)}
        />
      ))}

      {/* Reservation confirmation */}
      {selectedTrip && (
        <Modal isOpen onClose={() => setSelectedTrip(null)} title="Review your journey" maxWidth="md">
          <div className="seat-selection-flow">
            {selectedJourney && <div className="review-stops">
              <header>Scheduled · {formatMytDate(selectedJourney.boardingPlannedDeparture)}<span>{selectedTrip.busPlateNumber}</span></header>
              <div className="ride-pair">
                <span>{selectedJourney.boardingStopName}<time>{formatMytTime(selectedJourney.boardingPlannedDeparture)} MYT</time></span>
                <span>{selectedJourney.dropOffStopName}{reviewDestination && <time>{formatMytTime(reviewDestination.plannedArrival)} MYT{formatMytDate(reviewDestination.plannedArrival)!==formatMytDate(selectedJourney.boardingPlannedDeparture) ? " +1d" : ""}</time>}</span>
              </div>
              {selectedTrip.expectedDelayMinutes>0 && <strong>Reported delay +{selectedTrip.expectedDelayMinutes} min</strong>}
            </div>}

            {bookingError && (
              <div className="booking-error p-3 mb-4 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {bookingError}
              </div>
            )}

            {(selectedEligibility?.canReserve || selectedEligibility?.reason === "FULL") && (
              <p role="status" className="seat-tally">
                {availableSeatCount} of {tripSeats.length} {tripSeats.length === 1 ? "seat" : "seats"} available
              </p>
            )}
            {availableSeatCount === 0 && (
              <p className="seat-full">
                No single seat is free across this complete journey.
              </p>
            )}

            <div className="seat-confirmation-bar">
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                {selectedEligibility?.reason === "FULL" ? null : !selectedEligibility?.canReserve
                  ? eligibilityMessage(selectedEligibility?.reason, selectedEligibility?.opensAt)
                  : "A numbered seat will be assigned for your entire journey."}
              </span>

              {selectedEligibility?.canJoinWaitlist && !availableSeatCount && <p>We’ll reserve a seat automatically if one opens. Cancel before boarding starts if your plans change.</p>}
              {(selectedEligibility?.canReserve || selectedEligibility?.canJoinWaitlist) && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTrip(null)}
                  className="btn-ghost text-xs"
                >
                  Cancel
                </button>

                {availableSeatCount > 0 ? (
                  <button
                    disabled={!selectedEligibility?.canReserve || bookingLoading}
                    onClick={handleConfirmBooking}
                    className="btn-primary text-xs"
                  >
                    {bookingLoading ? "Confirming…" : "Confirm Reservation"}
                  </button>
                ) : (
                  <button
                    disabled={bookingLoading || !selectedEligibility?.canJoinWaitlist}
                    onClick={handleJoinWaitlist}
                    className="btn-primary text-xs"
                  >
                    {bookingLoading ? "Joining..." : "Join Waitlist"}
                  </button>
                )}
              </div>
              )}
            </div>
            <div className="walk-in-alternative">
              <p>
                <strong>Standing only</strong> Space isn’t guaranteed. The driver checks at boarding.
              </p>
              <button disabled={bookingLoading || !selectedEligibility?.canCreateWalkInIntent} onClick={handleGenerateWalkInPass}
                className={selectedEligibility?.canCreateWalkInIntent && !selectedEligibility.canReserve && !selectedEligibility.canJoinWaitlist ? "btn-primary" : "btn-ghost"}>
                Generate Walk-in Pass
              </button>
              {!selectedEligibility?.canCreateWalkInIntent && <small>Standing requests are unavailable at this stop right now.</small>}
            </div>
          </div>
        </Modal>
      )}

      {/* DYNAMIC QR MODAL */}
      {activePass && (
        <DynamicQRModal
          demoMode={demoMode}
          pass={activePass}
          onClose={() => setActivePass(null)}
        />
      )}

      {/* PENALTY APPEAL MODAL */}
      {appealPenalty && (
        <PenaltyAppealModal
          penalty={appealPenalty}
          onClose={() => setAppealPenalty(null)}
          onSuccess={() => {
            fetchPenalties();
            fetchUser();
          }}
        />
      )}
      <ConfirmModal
        isOpen={!!confirmCancelId}
        onClose={() => setConfirmCancelId(null)}
        onConfirm={() => { if (confirmCancelId) handleCancelBooking(confirmCancelId); }}
        title="Cancel Booking"
        message="Are you sure you want to cancel this booking? This action cannot be undone."
        confirmText="Yes, Cancel Booking"
        cancelText="Keep Booking"
        isDestructive={true}
      />
    </div>
  );
}
