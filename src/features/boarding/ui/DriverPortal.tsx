"use client";

import { useTripRealtime } from "@/features/realtime/ui";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bus,
  ChevronDown,
  DoorOpen,
  MapPin,
  MoreHorizontal,
  Play,
  QrCode,
  Route,
  UserCheck,
  Users,
  Timer,
  Calendar,
} from "lucide-react";
import toast from "react-hot-toast";

import ConfirmModal from "@/components/ConfirmModal";
import Modal from "@/components/Modal";
import MotionSurface from "@/components/MotionSurface";
import Navbar from "@/components/Navbar";
import { useCurrentUser } from "@/features/identity/ui";
import { operationalProgressLabel } from "@/features/trips/public";
import { useAuthoritativeRefresh } from "@/shared/ui/useAuthoritativeRefresh";
import { TripsTab, useTrips } from "@/features/trips/ui";
import type { CurrentUser } from "@/shared/ui/current-user";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";
import { formatMytTime } from "@/shared/time/operational-time";
import QRScannerModal from "./QRScannerModal";

interface ManifestPassenger {
  recordId: string;
  kind: "RESERVED" | "WALK_IN";
  passengerName: string;
  studentId: string | null;
  seatNumber: number | null;
  boardingStop: string;
  dropOffStop: string;
  boarded: boolean;
  alighted: boolean;
  expectedToBoardHere: boolean;
  expectedToAlightHere: boolean;
}

interface DriverManifest {
  trip: {
    id: string;
    routeName: string;
    busPlateNumber: string;
    status: "NOT_STARTED" | "BOARDING" | "DEPARTED" | "ARRIVED" | "CANCELLED";
    delayMinutes: number;
    delayReason: string | null;
    expectedDelayMinutes: number;
    expectedDelayReason: string | null;
    standingCapacity: number;
  };
  currentStop: { id: string; position: number; name: string; plannedDeparture: string; actualArrival: string | null; earliestDeparture: string | null } | null;
  stops: Array<{
    id: string;
    position: number;
    name: string;
    plannedDeparture: string;
    actualArrival: string | null;
    actualDeparture: string | null;
    passedAt: string | null;
  }>;
  manifest: ManifestPassenger[];
  nextEstimate: { at: string; source: "TIMETABLE" | "SIMULATED" } | null;
  pendingWalkIns: Array<{
    id: string;
    passengerName: string;
    studentId: string | null;
    boardingStop: string;
    dropOffStop: string;
    issuedAt: string;
  }>;
}

interface OperationTrip {
  id: string;
  routeName: string;
  lineCode: string;
  direction: "OUTBOUND" | "INBOUND";
  busPlateNumber: string;
  departureTime: string;
  status: "NOT_STARTED" | "BOARDING" | "DEPARTED" | "ARRIVED" | "CANCELLED";
  blockCode: string | null;
  blockSequence: number | null;
}

interface DriverOperation {
  state:
    | "CURRENT_OPERATION"
    | "UPCOMING"
    | "NO_ASSIGNMENT"
    | "MULTIPLE_ACTIVE_TRIPS";
  reason:
    | "ONGOING_TRIP"
    | "BOARDING_WINDOW_OPEN"
    | "WAITING_FOR_BOARDING_WINDOW"
    | "NO_ASSIGNED_TRIPS"
    | "MULTIPLE_ACTIVE_TRIPS"
    | "SERVICE_UNCONFIRMED"
    | "BUS_UNAVAILABLE";
  serverNow: string;
  activationAt: string | null;
  currentTrip: OperationTrip | null;
  nextTrip: OperationTrip | null;
  conflictTripIds: string[];
}

type DriverDialog = "delay" | "walkin" | null;

function errorMessage(data: unknown): string {
  if (typeof data !== "object" || data === null) return "Operation failed";
  const value = data as { error?: string | { message?: string } };
  return typeof value.error === "string"
    ? value.error
    : value.error?.message || "Operation failed";
}

export default function DriverPortal({
  initialUser,
  initialTime,
  demoMode,
}: {
  initialUser: CurrentUser;
  initialTime: string;
  demoMode: boolean;
}) {
  const { user, loading: userLoading } = useCurrentUser(initialUser);
  const { trips, loadingTrips, fetchTrips } = useTrips(undefined, user?.id);
  const [walkInStudentId, setWalkInStudentId] = useState("");
  const [walkInDropOff, setWalkInDropOff] = useState("");
  const [manualPassenger, setManualPassenger] = useState<{
    kind: "RESERVED" | "WALK_IN"; id: string; name: string; studentId: string | null;
  } | null>(null);
  const [manualCardChecked, setManualCardChecked] = useState(false);
  const [cardConfirmed, setCardConfirmed] = useState(false);
  const [operation, setOperation] = useState<DriverOperation | null>(null);
  const [operationLoading, setOperationLoading] = useState(true);
  const activeTripId = operation?.currentTrip?.id ?? null;
  const [manifest, setManifest] = useState<DriverManifest | null>(null);
  const [scannerMode, setScannerMode] = useState<
    "BOARDING" | "ALIGHTING" | null
  >(null);
  const [view, setView] = useState<"trip" | "manifest" | "timetable">("trip");
  useAuthoritativeRefresh(() => { void fetchTrips(); }, 12_000, view === "timetable");
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [dialog, setDialog] = useState<DriverDialog>(null);
  const [delayMinutes, setDelayMinutes] = useState("0");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingProgress, setPendingProgress] = useState<
    "DEPART_CURRENT_STOP" | "ARRIVE_NEXT_STOP" | null
  >(null);

  const refreshManifest = useCallback(async (tripId: string) => {
    const response = await fetch(`/api/trips/${tripId}/manifest`);
    const data = await response.json();
    if (!response.ok) {
      setManifest(null);
      toast.error(errorMessage(data));
      return;
    }
    setManifest(data);
  }, []);

  const refreshOperation = useCallback(async () => {
    const response = await fetch("/api/driver/operation", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(errorMessage(data));
    const resolved = data as DriverOperation;
    setOperation(resolved);
    if (resolved.currentTrip) {
      await refreshManifest(resolved.currentTrip.id);
    } else {
      setManifest(null);
    }
    setOperationLoading(false);
  }, [refreshManifest]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(
      () =>
        void refreshOperation().catch((error) => {
          setOperationLoading(false);
          toast.error(error.message);
        }),
      0,
    );
    const interval = window.setInterval(
      () => void refreshOperation().catch(() => undefined),
      5_000,
    );
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
    };
  }, [refreshOperation]);

  useTripRealtime(activeTripId, (event) => {
    if (event !== "location.changed") void refreshOperation().catch(() => undefined);
  });

  async function mutate(path: string, body: unknown) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(errorMessage(data));
    await Promise.all([refreshOperation(), fetchTrips()]);
    return data;
  }

  async function progress(action: string) {
    if (!activeTripId) return;
    try {
      await mutate(`/api/trips/${activeTripId}/progress`, { action });
      toast.success("Trip progress updated");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Progress update failed",
      );
    }
  }

  async function submitDialog(event: FormEvent) {
    event.preventDefault();
    if (!activeTripId || !dialog) return;
    setSubmitting(true);
    try {
      if (dialog === "delay") {
        const minutes = Number(delayMinutes);
        if (!Number.isInteger(minutes) || minutes < 0 || !reason.trim()) return;
        await mutate(`/api/trips/${activeTripId}/progress`, {
          action: "SET_DELAY",
          delayMinutes: minutes,
          reason: reason.trim(),
        });
        toast.success("Expected delay report updated");
      }
      setDialog(null);
      setReason("");
      setSecondaryOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Operation failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function admitCardWalkIn(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTripId || !cardConfirmed) return;
    try {
      await mutate(`/api/trips/${activeTripId}/manual-checkin`, {
        kind: "WALK_IN_CARD", studentId: walkInStudentId, dropOffTripStopId: walkInDropOff, identityCardConfirmed: true,
      });
      setWalkInStudentId("");
      setWalkInDropOff("");
      setCardConfirmed(false);
      toast.success("Standing passenger boarded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Walk-in admission failed");
    }
  }

  async function confirmManualPassenger(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTripId || !manualPassenger || !manualCardChecked) return;
    setSubmitting(true);
    try {
      const { kind, id } = manualPassenger;
      await mutate(`/api/trips/${activeTripId}/manual-checkin`, {
        kind, identityCardConfirmed: true, ...(kind === "RESERVED" ? { bookingId: id } : { walkInIntentId: id }),
      });
      toast.success(kind === "RESERVED" ? "Reserved passenger boarded manually" : "Walk-in passenger admitted");
      setDialog(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Manual boarding failed");
    } finally {
      setManualPassenger(null);
      setManualCardChecked(false);
      setSubmitting(false);
    }
  }

  async function manualAlight(passenger: ManifestPassenger) {
    if (!activeTripId) return;
    try {
      await mutate(`/api/trips/${activeTripId}/alight`, {
        mode: "MANUAL",
        kind: passenger.kind,
        recordId: passenger.recordId,
      });
      toast.success("Alighting recorded manually");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Manual alighting failed",
      );
    }
  }

  const loading = userLoading || (loadingTrips && trips.length === 0) || operationLoading;
  const boardNow =
    manifest?.manifest.filter(
      (passenger) => !passenger.boarded && passenger.expectedToBoardHere,
    ) ?? [];
  const onBoard =
    manifest?.manifest.filter(
      (passenger) => passenger.boarded && !passenger.alighted,
    ) ?? [];
  const alightHere = onBoard.filter(
    (passenger) => passenger.expectedToAlightHere,
  );
  const terminal = manifest?.trip.status === "ARRIVED";

  function manifestRows(
    passengers: ManifestPassenger[],
    kind: "board" | "alight" | "onboard" | "all",
  ) {
    return (
      <div className="manifest-rows">
        {passengers.map((passenger) => (
          <article
            key={`${kind}-${passenger.kind}-${passenger.recordId}`}
            className="manifest-row"
          >
            <div className="manifest-passenger">
              <span>Passenger</span>
              <strong>{passenger.passengerName}</strong>
              {passenger.studentId && <small>{passenger.studentId}</small>}
            </div>
            <div className="manifest-seat">
              <span>Seat</span>
              <strong>
                {passenger.kind === "RESERVED"
                  ? passenger.seatNumber
                  : "Standing"}
              </strong>
            </div>
            <div className="manifest-segment">
              <span>Journey segment</span>
              <p>
                {passenger.boardingStop} → {passenger.dropOffStop}
              </p>
            </div>
            <div className="manifest-state">
              <span>Boarding state</span>
              <strong
                className={`manifest-state-label ${passenger.alighted ? "is-alighted" : passenger.boarded ? "is-onboard" : "is-waiting"}`}
              >
                {passenger.alighted
                  ? "Alighted"
                  : passenger.boarded
                    ? "On board"
                    : "Waiting"}
              </strong>
            </div>
            {(kind === "board" && passenger.kind === "RESERVED") ||
            kind === "alight" ? (
              <div className="manifest-action">
                {kind === "board" && passenger.kind === "RESERVED" && (
                  <button
                    type="button"
                    onClick={() => setManualPassenger({ kind: "RESERVED", id: passenger.recordId, name: passenger.passengerName, studentId: passenger.studentId })}
                    className="btn-secondary"
                  >
                    Manual board
                  </button>
                )}
                {kind === "alight" && (
                  <button
                    type="button"
                    onClick={() => void manualAlight(passenger)}
                    className="btn-secondary"
                  >
                    Confirm alighted
                  </button>
                )}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    );
  }

  function manifestEmptyMessage(kind: "board" | "alight" | "onboard") {
    if (kind === "board")
      return manifest?.currentStop
        ? "No passengers waiting to board at this stop"
        : "No passengers currently waiting to board";
    if (kind === "alight")
      return manifest?.currentStop
        ? "No passengers alighting at this stop"
        : "No passengers currently due to alight";
    return "No passengers currently on board";
  }

  const nowMs = useOperationalClock(1_000, Date.parse(initialTime));
  const earliestDeparture = manifest?.currentStop?.earliestDeparture;
  const isFinalStop = manifest?.currentStop != null && manifest.currentStop.position === manifest.stops.length - 1;
  const nextStop = manifest?.stops.find((stop) => !stop.actualArrival && !stop.actualDeparture && !stop.passedAt);
  const remainingSeconds = earliestDeparture
    ? Math.max(0, Math.ceil((Date.parse(earliestDeparture) - nowMs) / 1000))
    : 0;
  const waitingToDepart = remainingSeconds > 0;

  function primaryAction() {
    if (!manifest || terminal) return null;
    if (manifest.trip.status === "NOT_STARTED")
      return (
        <button
          type="button"
          onClick={() => void progress("START_BOARDING")}
          className="driver-primary-action"
        >
          <Play aria-hidden /> Start boarding
        </button>
      );
    if (manifest.trip.status === "BOARDING" || (manifest.currentStop && !isFinalStop && alightHere.length === 0))
      return (
        <button
          type="button"
          onClick={() => setScannerMode("BOARDING")}
          className="driver-primary-action"
        >
          <QrCode aria-hidden /> Scan boarding pass
        </button>
      );
    if (manifest.currentStop && alightHere.length > 0)
      return (
        <button
          type="button"
          onClick={() => setScannerMode("ALIGHTING")}
          className="driver-primary-action"
        >
          <DoorOpen aria-hidden /> Scan alighting pass
        </button>
      );
    if (manifest.trip.status === "DEPARTED" && !manifest.currentStop)
      return (
        <button
          type="button"
          onClick={() => setPendingProgress("ARRIVE_NEXT_STOP")}
          className="driver-primary-action"
        >
          <MapPin aria-hidden /> Arrive next stop
        </button>
      );
    if (manifest.currentStop)
      return (
        <button
          type="button"
          disabled={waitingToDepart}
          onClick={() => setPendingProgress("DEPART_CURRENT_STOP")}
          className="driver-primary-action"
        >
          <Route aria-hidden /> {isFinalStop ? "Complete trip" : `Depart ${manifest.currentStop.name}`}
        </button>
      );
    return null;
  }

  const assignment = operation?.currentTrip ?? operation?.nextTrip ?? null;
  const isOverdueNotStarted =
    operation?.currentTrip?.status === "NOT_STARTED" &&
    Boolean(
      operation.serverNow &&
        new Date(operation.currentTrip.departureTime).getTime() <
          new Date(operation.serverNow).getTime(),
    );
  const formattedDepartureTime = assignment ? formatMytTime(assignment.departureTime) : "";
  const formattedActivationTime = operation?.activationAt
    ? formatMytTime(operation.activationAt)
    : null;

  return (
    <div className="driver-shell">
      <Navbar initialUser={user} />
      <main id="main-content" className="driver-content">
        <header className="driver-trip-selector">
          <h1 className="sr-only">Driver operations</h1>
          <section className="driver-assignment-summary" aria-live="polite">
            {operation?.state === "MULTIPLE_ACTIVE_TRIPS" ? (
              <div role="alert">
                <strong>Operational conflict</strong>
                <p>Multiple active assignments detected. Contact an administrator.</p>
              </div>
            ) : assignment ? (
              <div className="driver-duty-line">
                <span>
                  {operation?.currentTrip ? "Current assignment" : "Next assignment"}
                </span>
                <strong>{assignment.routeName}</strong>
                <p>
                  {assignment.direction === "INBOUND" ? "To campus" : "From campus"} · {assignment.busPlateNumber}
                </p>
                <small>
                  {formattedActivationTime && assignment.status === "NOT_STARTED"
                    ? `${formattedActivationTime} boarding opens · `
                    : ""}
                  {formattedDepartureTime} scheduled departure
                </small>
                {operation?.reason === "SERVICE_UNCONFIRMED" && <p role="alert">Service is unconfirmed. Contact Admin.</p>}
                {operation?.reason === "BUS_UNAVAILABLE" && <p role="alert">Assigned bus is unavailable or still in service. Contact Admin.</p>}
              </div>
            ) : (
              <div>
                <strong>No assignment</strong>
                <p>No operational or upcoming Trip is assigned.</p>
              </div>
            )}
          </section>
          <div className="shift-time"><time>{formatMytTime(new Date(nowMs))}</time> MYT</div>
        </header>

        <nav className="driver-view-nav" aria-label="Driver workspace">
          <button
            type="button"
            className={view === "trip" ? "active" : ""}
            aria-current={view === "trip" ? "page" : undefined}
            onClick={() => setView("trip")}
          >
            <Bus aria-hidden /> Trip
          </button>
          <button
            type="button"
            className={view === "manifest" ? "active" : ""}
            aria-current={view === "manifest" ? "page" : undefined}
            onClick={() => setView("manifest")}
          >
            <Users aria-hidden /> Manifest{" "}
            <span>{manifest?.manifest.length || 0}</span>
          </button>
          <button
            type="button"
            className={view === "timetable" ? "active" : ""}
            aria-current={view === "timetable" ? "page" : undefined}
            onClick={() => { setView("timetable"); void fetchTrips(); }}
          >
            <Calendar aria-hidden /> Timetable{" "}
          </button>
        </nav>

        <MotionSurface motionKey={view}>
          {loading && (
            <div className="driver-empty">Loading assigned Trips…</div>
          )}
          {!loading && trips.length === 0 && (
            <div className="driver-empty">
              No Trips are assigned to this driver.
            </div>
          )}

          {!loading &&
            view === "trip" &&
            operation?.state === "MULTIPLE_ACTIVE_TRIPS" && (
              <div className="driver-empty" role="alert">
                <AlertTriangle aria-hidden />
                <strong>Multiple active assignments detected.</strong>
                <p>Contact an administrator. Operational actions are disabled.</p>
              </div>
            )}

          {!loading && view === "trip" && operation?.state === "UPCOMING" && (
            <section className="driver-mission-surface">
              <div className="driver-empty">
                <Calendar aria-hidden />
                <strong>{operation.reason === "SERVICE_UNCONFIRMED" ? "Waiting for service confirmation" : operation.reason === "BUS_UNAVAILABLE" ? "Assigned bus unavailable" : "Waiting for the boarding window"}</strong>
                <p>{operation.reason === "SERVICE_UNCONFIRMED" || operation.reason === "BUS_UNAVAILABLE"
                  ? "Contact Admin to resolve this duty. Boarding controls will become available when the duty is cleared."
                  : formattedActivationTime ? `Boarding opens at ${formattedActivationTime} MYT.` : "The boarding window has not opened."}</p>
              </div>
            </section>
          )}

          {manifest && view === "trip" && (
            <section className="driver-mission-surface">
              <header className="driver-mission-header">
                <div className="driver-mission-controls">
                  <div className="active-trip-status">
                    <span className="badge badge-blue">
                      {manifest.trip.status === "NOT_STARTED" ? "Ready to start" : manifest.trip.status === "DEPARTED" ? "In service" : manifest.trip.status === "BOARDING" ? "Boarding" : manifest.trip.status.toLowerCase()}
                    </span>
                    {isOverdueNotStarted && (
                      <span className="badge badge-amber">
                        Departure overdue · Action required
                      </span>
                    )}
                    {manifest.trip.delayMinutes > 0 && (
                      <span className="badge badge-amber">
                        Expected delay {manifest.trip.delayMinutes} min
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-expanded={secondaryOpen}
                    onClick={() => setSecondaryOpen((value) => !value)}
                    className="driver-overflow"
                  >
                    <MoreHorizontal aria-hidden />
                    <span>More operations</span>
                    <ChevronDown aria-hidden />
                  </button>
                  {secondaryOpen && (
                    <div className="driver-secondary-menu">
                      <button
                        type="button"
                        onClick={() => {
                          setDialog("walkin");
                          setSecondaryOpen(false);
                        }}
                      >
                        <UserCheck aria-hidden /> Manual walk-in
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDelayMinutes(String(manifest.trip.delayMinutes));
                          setDialog("delay");
                          setSecondaryOpen(false);
                        }}
                      >
                        <AlertTriangle aria-hidden /> Report expected delay
                      </button>
                    </div>
                  )}
                </div>
              </header>
              <div className="driver-trip-workspace">
                <section className="active-trip-panel">
                  <div className="driver-current-stop">
                    <MapPin aria-hidden />
                    <div>
                      <span>{manifest.currentStop ? "Current stop" : "Trip progress"}</span>
                      <h2>
                        {manifest.currentStop
                          ? <><span className="sr-only">Current stop: </span>{manifest.currentStop.name}</>
                          : operationalProgressLabel(manifest.trip.status, null)}
                      </h2>
                    </div>
                  </div>
                  <dl className="driver-service-times">
                    {nextStop && <div><dt>{nextStop.position === 0 ? "First stop" : "Next stop"}</dt><dd>{nextStop.name}</dd></div>}
                    {manifest.nextEstimate && <div><dt>{manifest.nextEstimate.source === "SIMULATED" ? "Estimated · simulated GPS" : "Timetable estimate"}</dt><dd>{formatMytTime(manifest.nextEstimate.at)} MYT</dd></div>}
                    {manifest.currentStop && <div><dt>Scheduled departure</dt><dd>{formatMytTime(manifest.currentStop.plannedDeparture)} MYT</dd></div>}
                    {manifest.currentStop?.actualArrival && <div><dt>Actual arrival</dt><dd>{formatMytTime(manifest.currentStop.actualArrival)} MYT</dd></div>}
                    {manifest.trip.expectedDelayMinutes > 0 && <div><dt>Reported delay</dt><dd>+{manifest.trip.expectedDelayMinutes} min</dd></div>}
                  </dl>
                  <div className="driver-passenger-load">
                    <span data-priority={boardNow.length > 0}>
                      <strong className="tabular-nums">{boardNow.length}</strong>{" "}
                      expected here
                    </span>
                    <span>
                      <strong className="tabular-nums">{onBoard.length}</strong>{" "}
                      on board
                    </span>
                    <span data-priority={alightHere.length > 0}><strong className="tabular-nums">{alightHere.length}</strong> due to alight</span>
                  </div>
                  {manifest.trip.delayReason && (
                    <p className="delay-reason">{manifest.trip.delayReason}</p>
                  )}
                  <div className="driver-primary-area">
                    <span className={waitingToDepart ? "sr-only" : "driver-action-label"}>
                      {terminal ? "Current state" : "Next operation"}
                    </span>
                    {waitingToDepart && earliestDeparture && (
                      <p className="dwell">
                        <Timer aria-hidden size={20} /> Hold until {formatMytTime(earliestDeparture)} MYT
                        <strong role="timer">{Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, "0")} left</strong>
                      </p>
                    )}
                    {primaryAction() || (
                      <p>
                        This Trip is complete. No operational action is
                        available.
                      </p>
                    )}
                  </div>
                  {!terminal && (
                    <div className="driver-context-actions">
                      {manifest.currentStop && <button className="btn-secondary" onClick={() => setView("manifest")}><Users size={19} aria-hidden />Check passengers</button>}
                      {manifest.currentStop && (!isFinalStop || alightHere.length > 0) && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={waitingToDepart}
                            onClick={() =>
                              setPendingProgress("DEPART_CURRENT_STOP")
                            }
                          >
                            {isFinalStop ? "Complete trip" : "Depart stop"}
                          </button>
                        )}
                      {manifest.currentStop && manifest.trip.status === "DEPARTED" && !isFinalStop && alightHere.length > 0 && (
                        <button type="button" className="btn-secondary" onClick={() => setScannerMode("BOARDING")}><QrCode aria-hidden className="size-4" /> Scan boarding</button>
                      )}
                      {manifest.trip.status === "BOARDING" && alightHere.length > 0 && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setScannerMode("ALIGHTING")}
                        >
                          <DoorOpen aria-hidden className="size-4" /> Scan
                          alighting
                        </button>
                      )}
                    </div>
                  )}
                </section>

                <section
                  className="driver-progress-panel"
                  aria-labelledby="driver-route-progress"
                >
                  <div className="driver-panel-heading">
                    <div>
                      <h2 id="driver-route-progress">Route progress</h2>
                    </div>
                  </div>
                  <ol className="driver-stop-list">
                    {manifest.stops.map((stop) => {
                      const current = manifest.currentStop?.id === stop.id;
                      const passed = !!(stop.actualDeparture || stop.passedAt);
                      return (
                        <li
                          key={stop.id}
                          className={
                            current ? "current" : passed ? "passed" : stop.id === nextStop?.id ? "next" : ""
                          }
                        >
                          <span>{stop.position + 1}</span>
                          <div>
                            <strong>{stop.name}</strong>
                            <small>
                              {current
                                ? "Current stop"
                                : passed
                                  ? `Departed ${formatMytTime(stop.actualDeparture ?? stop.passedAt!)}`
                                  : `${stop.id === nextStop?.id ? "Next" : "Scheduled"} · ${formatMytTime(stop.plannedDeparture)}`}
                            </small>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              </div>
            </section>
          )}

          {manifest && view === "manifest" && (
            <section className="driver-manifest">
              <header>
                <div>
                  <h2>Passenger worklist</h2>
                  <button className="btn-secondary" onClick={() => setView("trip")}>Back to trip</button>
                  <p>
                    {manifest.trip.routeName} · {manifest.trip.busPlateNumber}
                  </p>
                </div>
                <strong>
                  {manifest.currentStop
                    ? `At ${manifest.currentStop.name}`
                    : manifest.trip.status === "NOT_STARTED" ? "Not started" : terminal ? "Service ended" : "Between stops"}
                </strong>
              </header>
              {[
                { title: "Board now", items: boardNow, kind: "board" as const },
                {
                  title: "Alight here",
                  items: alightHere,
                  kind: "alight" as const,
                },
                {
                  title: "On board",
                  items: onBoard.filter(
                    (passenger) => !passenger.expectedToAlightHere,
                  ),
                  kind: "onboard" as const,
                },
              ].map((group) => (
                <section
                  key={group.title}
                  className={`manifest-group group-${group.kind} ${group.items.length === 0 ? "empty" : ""} ${group.kind === "board" && group.items.length > 0 ? "priority" : group.kind === "alight" && boardNow.length === 0 && group.items.length > 0 ? "priority" : ""}`}
                >
                  <h3>
                    {group.title}
                    <span>{group.items.length}</span>
                  </h3>
                  {group.items.length === 0 ? (
                    <p className="manifest-empty">
                      {manifestEmptyMessage(group.kind)}
                    </p>
                  ) : (
                    manifestRows(group.items, group.kind)
                  )}
                </section>
              ))}
              <details className="manifest-archive">
                <summary>
                  <span>All passengers</span>
                  <span className="tabular-nums">
                    {manifest.manifest.length}
                  </span>
                </summary>
                {manifest.manifest.length > 0 ? (
                  manifestRows(manifest.manifest, "all")
                ) : (
                  <p className="manifest-empty">
                    No passengers are attached to this Trip
                  </p>
                )}
              </details>
            </section>
          )}

          {view === "timetable" && (
            <TripsTab
              isDriverPortal={true}
              trips={trips}
              onOpenModal={null}
              onEditTrip={null}
            />
          )}
        </MotionSurface>
      </main>

      {scannerMode && activeTripId && (
        <QRScannerModal
          demoMode={demoMode}
          tripId={activeTripId}
          routeName={manifest?.trip.routeName}
          currentStopName={manifest?.currentStop?.name ?? undefined}
          mode={scannerMode}
          onClose={() => setScannerMode(null)}
          onSuccess={() => void refreshManifest(activeTripId)}
        />
      )}

      <Modal isOpen={manualPassenger !== null} title="Confirm identity card" onClose={() => { setManualPassenger(null); setManualCardChecked(false); }}>
        {manualPassenger && <form className="driver-dialog-form" onSubmit={confirmManualPassenger}>
          <p>{manualPassenger.name} · {manualPassenger.studentId ?? "Student ID unavailable"}</p>
          <label><input type="checkbox" checked={manualCardChecked} onChange={(event) => setManualCardChecked(event.target.checked)} /> I visually checked the physical student card</label>
          <button type="submit" className="btn-primary" disabled={!manualCardChecked || submitting}>Confirm manual boarding</button>
        </form>}
      </Modal>

      <Modal
        isOpen={dialog !== null && !manualPassenger}
        onClose={() => !submitting && setDialog(null)}
        title={dialog === "delay" ? "Report expected delay" : "Manual walk-in admission"}
        maxWidth="sm"
      >
        <form onSubmit={submitDialog} className="driver-operation-form">
          {dialog === "delay" && (
            <label>
              <span>Expected delay in minutes</span>
              <input
                className="input-field tabular-nums"
                type="number"
                min="0"
                step="1"
                required
                value={delayMinutes}
                onChange={(event) => setDelayMinutes(event.target.value)}
              />
            </label>
          )}
          {dialog === "delay" && (
            <label>
              <span>{"Operational reason"}</span>
              <select
                className="input-field"
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">Select reason</option>
                <option>Traffic</option>
                <option>Boarding congestion</option>
                <option>Vehicle issue</option>
                <option>Other</option>
              </select>
            </label>
          )}
          {dialog === "walkin" && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-muted)]">
                Pending passengers for this Trip and current stop. Admission
                rechecks standing capacity across the complete journey.
              </p>
              {manifest?.pendingWalkIns.length ? (
                manifest.pendingWalkIns.map((intent) => (
                  <article key={intent.id} className="rounded-xl border border-[var(--border)] p-3">
                    <strong className="block text-sm">{intent.passengerName}</strong>
                    <small className="block text-[var(--text-muted)]">
                      {intent.studentId || "Student ID unavailable"}
                    </small>
                    <p className="mt-2 text-xs">{intent.boardingStop} → {intent.dropOffStop}</p>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setManualPassenger({ kind: "WALK_IN", id: intent.id, name: intent.passengerName, studentId: intent.studentId })}
                      className="btn-primary mt-3 w-full"
                    >
                      Admit
                    </button>
                  </article>
                ))
              ) : (
                <p className="text-sm">No eligible pending walk-in passengers at this stop.</p>
              )}
            </div>
          )}
          <div className="driver-form-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setDialog(null)}
            >
              Back
            </button>
            {dialog === "delay" && (
              <button disabled={submitting} className="btn-primary">
                {submitting ? "Saving…" : "Confirm"}
              </button>
            )}
          </div>
        </form>
        {dialog === "walkin" && manifest?.currentStop && <form className="driver-dialog-form" onSubmit={admitCardWalkIn}>
          <label>Registered Student ID<input className="input-field" required value={walkInStudentId} onChange={(event) => setWalkInStudentId(event.target.value)} /></label>
          <label>Drop-off stop<select className="input-field" required value={walkInDropOff} onChange={(event) => setWalkInDropOff(event.target.value)}>
            <option value="">Choose a stop</option>
            {manifest.stops.filter((stop) => stop.position > (manifest.currentStop?.position ?? Infinity)).map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}
          </select></label>
          <label><input type="checkbox" checked={cardConfirmed} onChange={(event) => setCardConfirmed(event.target.checked)} /> I checked the physical student card</label>
          <button className="btn-primary" type="submit" disabled={!cardConfirmed}>Admit standing passenger</button>
        </form>}
      </Modal>
      <ConfirmModal
        isOpen={pendingProgress !== null}
        onClose={() => setPendingProgress(null)}
        onConfirm={() => {
          if (pendingProgress) void progress(pendingProgress);
          setPendingProgress(null);
        }}
        title={
          pendingProgress === "DEPART_CURRENT_STOP"
            ? isFinalStop ? "Complete this trip?" : "Depart current stop?"
            : "Arrive at next stop?"
        }
        message={
          pendingProgress === "DEPART_CURRENT_STOP"
            ? isFinalStop ? "Confirm the shuttle has finished service at the terminal." : "Boarding at this stop will close when the Trip departs."
            : "Confirm that the shuttle has arrived at the next stop."
        }
        confirmText="Confirm progress"
        cancelText="Go back"
      />
    </div>
  );
}
