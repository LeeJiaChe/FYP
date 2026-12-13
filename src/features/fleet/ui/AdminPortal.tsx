"use client";

import React, { useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { useTripRealtime } from "@/features/realtime/ui";
import Navbar from "@/components/Navbar";
import ConfirmModal from "@/components/ConfirmModal";
import Modal from "@/components/Modal";
import { DriversTab, StudentsTab, useCurrentUser } from "@/features/identity/ui";
import { TripsTab, useTrips } from "@/features/trips/ui";
import { resolveAdminMonitoredTripId, selectAdminActiveTrips } from "@/features/trips/public";
import { LiveMonitoringTab } from "@/features/location/ui";
import BusesTab from "@/features/fleet/ui/BusesTab";
import RoutesTab from "@/features/fleet/ui/RoutesTab";
import StopsTab from "@/features/fleet/ui/StopsTab";
import { AppealsTab } from "@/features/penalties/ui";
import { AnalyticsTab } from "@/features/analytics/ui";
import type { CurrentUser } from "@/shared/ui/current-user";
import {
  formatMytDate,
  formatMytDateTime,
  formatMytTime,
  isoToMytLocalDateTime,
  mytLocalDateTimeToIso,
} from "@/shared/time/operational-time";
import { useAuthoritativeRefresh } from "@/shared/ui/useAuthoritativeRefresh";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";

import {
  Activity,
  LayoutDashboard,
  Bus,
  MapPin,
  Calendar,
  CreditCard,
  BarChart3,
  UserRound,
  Menu,
  Route as RouteIcon,
  X,
} from "lucide-react";

type AdminView =
  | "dashboard"
  | "live"
  | "stops"
  | "buses"
  | "routes"
  | "trips"
  | "drivers"
  | "students"
  | "appeals"
  | "analytics";

export default function AdminPortal({
  initialUser,
  initialTime,
}: {
  initialUser: CurrentUser;
  initialTime: string;
}) {
  const operationalNow = useOperationalClock(30_000, Date.parse(initialTime));
  const { user } = useCurrentUser(initialUser);
  const { trips, fetchTrips, tripsFailed, loadingTrips } = useTrips();
  const [activeTab, setActiveTab] = useState<AdminView>("dashboard");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [adminNavOpen, setAdminNavOpen] = useState(false);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeTab]);
  const showTripOperations = activeTab === "dashboard" || activeTab === "live" || activeTab === "trips";
  useAuthoritativeRefresh(
    () => {
      void fetchTrips();
    },
    12_000,
    showTripOperations,
  );
  useEffect(() => {
    if (activeTab !== "live" && activeTab !== "trips") return;
    const query = window.setTimeout(() => {
      void fetchTrips();
    }, 0);
    return () => window.clearTimeout(query);
  }, [activeTab, fetchTrips]);
  const adminMenuButtonRef = useRef<HTMLButtonElement>(null);
  const adminSidebarRef = useRef<HTMLElement>(null);

  // Realtime Live Seat Monitoring state
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const activeTrips = selectAdminActiveTrips(trips);
  const activeTripId = resolveAdminMonitoredTripId(trips, selectedTripId);
  const [liveTripDetails, setLiveTripDetails] = useState<any>(null);
  const displayedLiveTripDetails = liveTripDetails?.id === activeTripId ? liveTripDetails : null;

  // CRUD Data State
  const [buses, setBuses] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [lines, setLines] = useState<any[]>([]);
  const [serviceBlocks, setServiceBlocks] = useState<any[]>([]);
  const [stops, setStops] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [appeals, setAppeals] = useState<any[]>([]);

  // Modals / Forms state
  const [showBusModal, setShowBusModal] = useState(false);
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newBus, setNewBus] = useState({
    plateNumber: "",
    seatedCapacity: 20,
    standingCapacity: 8,
    status: "ACTIVE",
  });

  const [showRouteModal, setShowRouteModal] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [newRoute, setNewRoute] = useState({
    lineId: "",
    direction: "OUTBOUND" as "OUTBOUND" | "INBOUND",
    name: "",
    routeStops: [
      { stopId: "", travelDurationToNextMinutes: 10 },
      { stopId: "", travelDurationToNextMinutes: null as number | null },
    ],
  });

  const [showTripModal, setShowTripModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [assignmentReason, setAssignmentReason] = useState("");
  const [editingDeparture, setEditingDeparture] = useState("");
  const [arrivalCorrection, setArrivalCorrection] = useState<{
    tripId: string;
    id: string;
    stopName: string;
    actualArrival: string;
  } | null>(null);
  const [arrivalReason, setArrivalReason] = useState("");
  const [confirmServiceTrip, setConfirmServiceTrip] = useState<string | null>(null);
  const [serviceTime, setServiceTime] = useState("");
  const [serviceReason, setServiceReason] = useState("");
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [newTrip, setNewTrip] = useState({
    lineId: "",
    routeId: "",
    busId: "",
    driverId: "",
    blockId: "",
    departureTime: "",
  });
  const [newBlock, setNewBlock] = useState({
    code: "",
    serviceDate: "",
    busId: "",
  });
  const [bulkInput, setBulkInput] = useState({
    routeId: "",
    serviceDateFrom: "",
    serviceDateTo: "",
    weekdays: [] as number[],
    startTime: "08:00",
    endTime: "10:00",
    headwayMinutes: 30,
    busIds: [] as string[],
    driverIds: [] as string[],
    blockId: "",
  });
  const [bulkPreview, setBulkPreview] = useState<any | null>(null);

  const [selectedAppeal, setSelectedAppeal] = useState<any>(null);
  const [adminComment, setAdminComment] = useState("");
  const [stopForm, setStopForm] = useState<any | null>(null);
  const [driverForm, setDriverForm] = useState<any | null>(null);
  const [destructiveTarget, setDestructiveTarget] = useState<{
    kind: "stop" | "route" | "bus";
    item: any;
  } | null>(null);
  const [cancelTripTarget, setCancelTripTarget] = useState<any | null>(null);
  const [cancelTripReason, setCancelTripReason] = useState("");

  useEffect(() => {
    fetchBuses();
    fetchRoutes();
    fetchLines();
    fetchServiceBlocks();
    fetchStops();
    fetchDrivers();
  }, []);

  useAuthoritativeRefresh(() => {
    void fetchAppeals();
  }, 15_000);
  useEffect(() => {
    if (activeTab !== "dashboard" && activeTab !== "appeals") return;
    const timer = window.setTimeout(() => void fetchAppeals(), 0);
    return () => window.clearTimeout(timer);
  }, [activeTab]);

  useEffect(() => {
    if (!showBusModal && !showRouteModal && !showTripModal && !showBlockModal && !showBulkModal) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setShowBusModal(false);
      setShowRouteModal(false);
      setShowTripModal(false);
      setShowBlockModal(false);
      setShowBulkModal(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showBlockModal, showBulkModal, showBusModal, showRouteModal, showTripModal]);

  useEffect(() => {
    if (!adminNavOpen) return;
    const menuButton = adminMenuButtonRef.current;
    const closeNavigation = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAdminNavOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const sidebar = adminSidebarRef.current;
      if (!sidebar) return;
      const items = Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])",
        ),
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    adminSidebarRef.current?.querySelector<HTMLElement>("button")?.focus();
    document.addEventListener("keydown", closeNavigation);
    return () => {
      document.removeEventListener("keydown", closeNavigation);
      menuButton?.focus();
    };
  }, [adminNavOpen]);

  useEffect(() => {
    if (!activeTripId) return;

    const initialFetch = window.setTimeout(() => void fetchTripDetails(activeTripId), 0);

    const fallback = window.setInterval(() => void fetchTripDetails(activeTripId), 15_000);
    return () => {
      window.clearTimeout(initialFetch);
      window.clearInterval(fallback);
    };
  }, [activeTripId]);

  useTripRealtime(activeTripId, (event) => {
    if (!activeTripId) return;
    if (event === "trip.changed" || event === "connect") {
      void refreshTripLifecycle(activeTripId);
    } else {
      void fetchTripDetails(activeTripId);
    }
  });

  async function refreshTripLifecycle(tripId: string) {
    const [, refreshedTrips] = await Promise.all([fetchTripDetails(tripId), fetchTrips()]);
    if (refreshedTrips) {
      setSelectedTripId((current) => resolveAdminMonitoredTripId(refreshedTrips, current));
    }
  }

  async function fetchTripDetails(tripId: string) {
    try {
      const res = await fetch(`/api/trips/${tripId}`);
      if (res.ok) {
        const data = await res.json();
        setLiveTripDetails(data.trip);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchBuses() {
    try {
      const res = await fetch("/api/admin/buses");
      if (res.ok) {
        const data = await res.json();
        setBuses(data.buses || []);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchRoutes() {
    try {
      const res = await fetch("/api/admin/routes");
      if (res.ok) {
        const data = await res.json();
        setRoutes(data.routes || []);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchLines() {
    try {
      const res = await fetch("/api/admin/lines");
      if (res.ok) setLines((await res.json()).lines || []);
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchServiceBlocks() {
    try {
      const res = await fetch("/api/admin/service-blocks");
      if (res.ok) setServiceBlocks((await res.json()).serviceBlocks || []);
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchStops() {
    try {
      const res = await fetch("/api/admin/stops");
      if (res.ok) {
        const data = await res.json();
        setStops(data.stops || []);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchDrivers() {
    try {
      const res = await fetch("/api/admin/drivers-list");
      if (res.ok) {
        const data = await res.json();
        setDrivers(data.drivers || []);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
  }

  async function fetchAppeals() {
    try {
      const res = await fetch("/api/appeals");
      if (res.ok) {
        const data = await res.json();
        const nextAppeals = data.appeals || [];
        setAppeals(nextAppeals);
        setSelectedAppeal((current: any) =>
          current ? (nextAppeals.find((appeal: any) => appeal.id === current.id) ?? null) : null,
        );
        return nextAppeals;
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    }
    return null;
  }

  function pendingBusTrips(busId: string | null) {
    return trips.filter((trip: any) => trip.busId === busId && trip.status === "NOT_STARTED");
  }

  async function handleCreateBus(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/buses", {
        method: editingBusId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingBusId
            ? {
                id: editingBusId,
                ...newBus,
                confirmedTripIds:
                  newBus.status !== "ACTIVE" &&
                  buses.find((bus: any) => bus.id === editingBusId)?.status === "ACTIVE"
                    ? pendingBusTrips(editingBusId).map((trip: any) => trip.id)
                    : undefined,
              }
            : newBus,
        ),
      });

      if (res.ok) {
        toast.success(editingBusId ? "Bus updated successfully" : "Bus created successfully");
        setShowBusModal(false);
        setEditingBusId(null);
        setNewBus({
          plateNumber: "",
          seatedCapacity: 20,
          standingCapacity: 8,
          status: "ACTIVE",
        });
        await Promise.all([fetchBuses(), fetchTrips()]);
      } else {
        const data = await res.json();
        toast.error(
          typeof data.error === "string" ? data.error : data.error?.message || "Failed to save bus",
        );
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateRoute(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/routes", {
        method: editingRouteId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingRouteId ? { id: editingRouteId } : {}),
          lineId: newRoute.lineId,
          direction: newRoute.direction,
          name: newRoute.name,
          stops: newRoute.routeStops,
        }),
      });

      if (res.ok) {
        toast.success(
          editingRouteId
            ? "Route updated; existing Trip snapshots are unchanged"
            : "Route created successfully",
        );
        setShowRouteModal(false);
        setEditingRouteId(null);
        setNewRoute({
          lineId: "",
          direction: "OUTBOUND",
          name: "",
          routeStops: [
            { stopId: "", travelDurationToNextMinutes: 10 },
            { stopId: "", travelDurationToNextMinutes: null },
          ],
        });
        fetchRoutes();
      } else {
        const data = await res.json();
        toast.error(
          typeof data.error === "string" ? data.error : data.error?.message || "Failed to create route",
        );
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = editingTripId
        ? {
            driverId: newTrip.driverId || null,
            busId: newTrip.busId,
            reason: assignmentReason.trim() || undefined,
            departureTime:
              newTrip.departureTime !== editingDeparture
                ? mytLocalDateTimeToIso(newTrip.departureTime)
                : undefined,
          }
        : {
            routeId: newTrip.routeId,
            busId: newTrip.busId,
            driverId: newTrip.driverId || undefined,
            blockId: newTrip.blockId || undefined,
            departureTime: newTrip.departureTime ? mytLocalDateTimeToIso(newTrip.departureTime) : "",
          };

      const res = await fetch(editingTripId ? `/api/trips/${editingTripId}` : "/api/trips", {
        method: editingTripId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        toast.success(editingTripId ? "Trip schedule updated" : "Trip scheduled successfully");
        setShowTripModal(false);
        setEditingTripId(null);
        setNewTrip({
          lineId: "",
          routeId: "",
          busId: "",
          driverId: "",
          blockId: "",
          departureTime: "",
        });
        await Promise.all([fetchTrips(), fetchServiceBlocks()]);
      } else {
        const errData = await res.json();
        toast.error(`Failed to schedule trip: ${errData.error?.message || errData.error || res.status}`);
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  }

  function bulkPayload() {
    return { ...bulkInput, blockId: bulkInput.blockId || undefined };
  }

  async function handleBulkPreview(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setBulkPreview(null);
    try {
      const response = await fetch("/api/admin/trips/bulk-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bulkPayload()),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? result.error ?? "Preview failed");
      setBulkPreview(result.preview);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preview failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleBulkConfirm() {
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/admin/trips/bulk-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bulkPayload()),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? result.error ?? "Generation failed");
      toast.success(`${result.createdCount} Trips created`);
      setShowBulkModal(false);
      setBulkPreview(null);
      await Promise.all([fetchTrips(), fetchServiceBlocks()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Generation failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateBlock(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await mutateSimple("/api/admin/service-blocks", "POST", newBlock);
      toast.success("ServiceBlock created");
      setShowBlockModal(false);
      setNewBlock({ code: "", serviceDate: "", busId: "" });
      await fetchServiceBlocks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create ServiceBlock");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function mutateSimple(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok)
      throw new Error(
        typeof data.error === "string" ? data.error : data.error?.message || "Operation failed",
      );
    return data;
  }

  function handleCreateStop(existing?: any) {
    setStopForm({
      id: existing?.id,
      code: existing?.code ?? "",
      name: existing?.name ?? "",
      latitude: String(existing?.latitude ?? "3.215"),
      longitude: String(existing?.longitude ?? "101.728"),
    });
  }

  async function submitStop(event: React.FormEvent) {
    event.preventDefault();
    if (!stopForm) return;
    try {
      setIsSubmitting(true);
      await mutateSimple("/api/admin/stops", stopForm.id ? "PATCH" : "POST", {
        ...(stopForm.id ? { id: stopForm.id } : {}),
        code: stopForm.code,
        name: stopForm.name,
        latitude: Number(stopForm.latitude),
        longitude: Number(stopForm.longitude),
      });
      toast.success(stopForm.id ? "Stop updated" : "Stop created");
      setStopForm(null);
      fetchStops();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDeactivateStop(stop: any) {
    setDestructiveTarget({ kind: "stop", item: stop });
  }

  function handleDeactivateRoute(route: any) {
    setDestructiveTarget({ kind: "route", item: route });
  }

  function handleRetireBus(bus: any) {
    setDestructiveTarget({ kind: "bus", item: bus });
  }

  function handleDriver(existing?: any) {
    setDriverForm({
      id: existing?.id,
      name: existing?.name ?? "",
      email: existing?.email ?? "",
      password: "",
    });
  }

  async function submitDriver(event: React.FormEvent) {
    event.preventDefault();
    if (!driverForm) return;
    try {
      setIsSubmitting(true);
      await mutateSimple("/api/admin/drivers", driverForm.id ? "PATCH" : "POST", {
        ...(driverForm.id ? { id: driverForm.id } : { password: driverForm.password }),
        name: driverForm.name,
        email: driverForm.email,
      });
      toast.success(driverForm.id ? "Driver updated" : "Driver created");
      setDriverForm(null);
      fetchDrivers();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleCancelTrip(trip: any) {
    setCancelTripReason("");
    setCancelTripTarget(trip);
  }

  async function confirmDestructive() {
    if (!destructiveTarget) return;
    const { kind, item } = destructiveTarget;
    try {
      if (kind === "stop") {
        await mutateSimple(`/api/admin/stops?id=${item.id}`, "DELETE");
        await Promise.all([fetchStops(), fetchRoutes()]);
        toast.success("Stop deactivated");
      }
      if (kind === "route") {
        await mutateSimple(`/api/admin/routes?id=${item.id}`, "DELETE");
        await fetchRoutes();
        toast.success("Route deactivated");
      }
      if (kind === "bus") {
        const query = new URLSearchParams({ id: item.id });
        if (item.status === "ACTIVE")
          pendingBusTrips(item.id).forEach((trip: any) => query.append("tripId", trip.id));
        await mutateSimple(`/api/admin/buses?${query}`, "DELETE");
        await Promise.all([fetchBuses(), fetchTrips()]);
        toast.success("Bus retired");
      }
      setDestructiveTarget(null);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  async function submitCancelTrip(event: React.FormEvent) {
    event.preventDefault();
    if (!cancelTripTarget || !cancelTripReason.trim()) return;
    try {
      setIsSubmitting(true);
      const result = await mutateSimple(`/api/trips/${cancelTripTarget.id}`, "DELETE", {
        reason: cancelTripReason.trim(),
      });
      toast.success(result.trip.interruptedAt ? "Service interrupted" : "Trip cancelled");
      setCancelTripTarget(null);
      fetchTrips();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReviewAppeal(appealId: string, status: "APPROVED" | "REJECTED") {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/appeals/${appealId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, adminComment }),
      });

      if (res.ok) {
        const data = await res.json();
        const resolvedStatus = data.result.status;
        const resolvedAt = new Date().toISOString();
        setAppeals((current) =>
          current.map((appeal) =>
            appeal.id === appealId
              ? {
                  ...appeal,
                  status: resolvedStatus,
                  adminComment,
                  resolvedAt,
                  reviewedBy: user?.name ?? null,
                }
              : appeal,
          ),
        );
        setSelectedAppeal((current: any) =>
          current?.id === appealId
            ? {
                ...current,
                status: resolvedStatus,
                adminComment,
                resolvedAt,
                reviewedBy: user?.name ?? null,
              }
            : current,
        );
        toast.success(`Appeal ${resolvedStatus.toLowerCase()} successfully`);
        setAdminComment("");
        await fetchAppeals();
      } else {
        const data = await res.json();
        toast.error(
          typeof data.error === "string" ? data.error : data.error?.message || "Failed to process appeal",
        );
        await fetchAppeals();
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  }

  const pendingAppeals = appeals.filter((appeal) => appeal.status === "PENDING").length;
  const upcomingTrips = trips.filter(
    (trip) => trip.status === "NOT_STARTED" && new Date(trip.departureTime).getTime() >= operationalNow,
  );
  const unresolvedTrips = trips.filter(
    (trip) => trip.serviceState === "SERVICE_UNCONFIRMED" || trip.serviceState === "AWAITING_STAFFING",
  );
  const conflictingDuties = activeTrips.filter((trip) =>
    activeTrips.some(
      (other) =>
        other.id !== trip.id &&
        (other.busId === trip.busId || (trip.driverId && other.driverId === trip.driverId)),
    ),
  );
  const attentionBuses = buses.filter((bus) => bus.status !== "ACTIVE");
  const adminNavigation: Array<{
    label: string;
    items: Array<{
      id: AdminView;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }>;
  }> = [
    {
      label: "Overview",
      items: [
        { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
        { id: "live", label: "Live Operations", icon: Activity },
      ],
    },
    {
      label: "Fleet & schedule",
      items: [
        { id: "trips", label: "Timetable", icon: Calendar },
        { id: "buses", label: "Buses", icon: Bus },
        { id: "routes", label: "Routes", icon: RouteIcon },
        { id: "stops", label: "Stops", icon: MapPin },
        { id: "drivers", label: "Drivers", icon: UserRound },
      ],
    },
    {
      label: "Passengers",
      items: [
        { id: "students", label: "Students", icon: UserRound },
        { id: "appeals", label: "Appeals", icon: CreditCard },
      ],
    },
    {
      label: "Insights",
      items: [{ id: "analytics", label: "Analytics", icon: BarChart3 }],
    },
  ];

  return (
    <div className="admin-shell">
      <Navbar initialUser={user} />
      <button
        ref={adminMenuButtonRef}
        type="button"
        onClick={() => setAdminNavOpen(true)}
        aria-expanded={adminNavOpen}
        aria-controls="admin-navigation-drawer"
        className="admin-mobile-menu"
      >
        <Menu aria-hidden className="size-5" /> Administration menu
      </button>
      <div className="admin-layout">
        {adminNavOpen && (
          <button
            type="button"
            className="admin-nav-scrim"
            aria-label="Close administration menu"
            onClick={() => setAdminNavOpen(false)}
          />
        )}
        <aside
          ref={adminSidebarRef}
          id="admin-navigation-drawer"
          aria-label="Administration navigation"
          className={`admin-sidebar ${adminNavOpen ? "open" : ""}`}
        >
          <div className="admin-sidebar-heading">
            <div>
              <strong>Administration</strong>
            </div>
            <button
              type="button"
              onClick={() => setAdminNavOpen(false)}
              aria-label="Close administration menu"
            >
              <X aria-hidden />
            </button>
          </div>
          <nav aria-label="Administration sections">
            {adminNavigation.map((group) => (
              <section key={group.label}>
                <h2>{group.label}</h2>
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={id}
                    onClick={() => {
                      setReviewOnly(false);
                      setActiveTab(id);
                      setAdminNavOpen(false);
                    }}
                    aria-current={activeTab === id ? "page" : undefined}
                    className={activeTab === id ? "active" : ""}
                  >
                    <Icon aria-hidden className="size-4" />
                    <span>{label}</span>
                    {id === "appeals" && pendingAppeals > 0 && <small>{pendingAppeals}</small>}
                  </button>
                ))}
              </section>
            ))}
          </nav>
        </aside>

        <main id="main-content" className="admin-content">
          {showTripOperations && tripsFailed && (
            <p role="alert">
              Service updates unavailable.{" "}
              <button className="btn-secondary" onClick={fetchTrips}>
                Retry
              </button>
            </p>
          )}
          {activeTab === "dashboard" && !trips.length && loadingTrips && (
            <p role="status">Loading operations…</p>
          )}
          {activeTab === "dashboard" && (trips.length > 0 || (!loadingTrips && !tripsFailed)) && (
            <div className="dispatch">
              <header>
                <div>
                  <h1 className="section-title">Operations overview</h1>
                  <p>
                    {formatMytDate(new Date(operationalNow), {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}{" "}
                    · {formatMytTime(new Date(operationalNow))} MYT
                  </p>
                </div>
                <button className="btn-secondary" onClick={() => setActiveTab("live")}>
                  <Activity size={17} aria-hidden />
                  Open Live Operations
                </button>
              </header>
              <div className="dispatch-grid">
                <div>
                  <section className="working-routes">
                    <h2>
                      In service <span>{activeTrips.length}</span>
                    </h2>
                    {!activeTrips.length && <p>No shuttles are currently running.</p>}
                    {activeTrips.slice(0, 5).map((trip) => {
                      const next = trip.tripStops?.find((stop) => !stop.actualDeparture && !stop.passedAt);
                      return (
                        <article key={trip.id}>
                          <div>
                            <p>
                              {trip.busPlateNumber} · {trip.status === "BOARDING" ? "Boarding" : "In service"}
                              {!!trip.expectedDelayMinutes && <b> +{trip.expectedDelayMinutes} min</b>}
                            </p>
                            <h3>{trip.routeName}</h3>
                            <p>{next && (next.actualArrival ? "At " : "Next · ") + next.stopName}</p>
                          </div>
                          <button
                            className="btn-secondary"
                            onClick={() => {
                              setSelectedTripId(trip.id);
                              setActiveTab("live");
                            }}
                          >
                            Monitor
                          </button>
                        </article>
                      );
                    })}
                  </section>
                  <section className="dispatch-next">
                    <h2>
                      Upcoming trips <span>{upcomingTrips.length}</span>
                    </h2>
                    {!upcomingTrips.length && <p>No upcoming departures scheduled.</p>}
                    {upcomingTrips.slice(0, 6).map((trip) => (
                      <article key={trip.id}>
                        <time>
                          {formatMytTime(trip.departureTime)}
                          <small>
                            {formatMytDate(trip.departureTime, { month: "short", day: "numeric" })}
                          </small>
                        </time>
                        <div>
                          <strong>{trip.routeName}</strong>
                          <small>
                            {trip.driverName || "Driver needed"}
                            {trip.blockCode && " · " + trip.blockCode}
                          </small>
                        </div>
                        <span>{trip.busPlateNumber}</span>
                      </article>
                    ))}
                    <button
                      className="btn-ghost"
                      onClick={() => {
                        setReviewOnly(false);
                        setActiveTab("trips");
                      }}
                    >
                      View all departures →
                    </button>
                  </section>
                </div>
                <aside>
                  <h2>Needs attention</h2>
                  <button
                    onClick={() => {
                      setReviewOnly(true);
                      setActiveTab("trips");
                    }}
                  >
                    Confirmation or staffing <b>{unresolvedTrips.length}</b>
                  </button>
                  {unresolvedTrips.slice(0, 3).map((t) => (
                    <p className="duty-alert" key={t.id}>
                      <strong>{t.serviceState === "AWAITING_STAFFING" ? "Driver needed" : "Unconfirmed"} · {t.busPlateNumber}</strong>
                      {formatMytDate(t.departureTime, {month:"short",day:"numeric"})} · {formatMytTime(t.departureTime)} MYT
                      <span>{t.routeName}</span>
                    </p>
                  ))}
                  {!!conflictingDuties.length && (
                    <button onClick={() => setActiveTab("live")}>
                      Assignment conflicts <b>{conflictingDuties.length}</b>
                    </button>
                  )}
                  <button onClick={() => setActiveTab("appeals")}>
                    Pending appeals <b>{pendingAppeals}</b>
                  </button>
                  <button onClick={() => setActiveTab("buses")}>
                    Inactive buses <b>{attentionBuses.length}</b>
                  </button>
                </aside>
              </div>
            </div>
          )}

          {activeTab === "live" && (
            <LiveMonitoringTab
              trips={activeTrips}
              selectedTripId={activeTripId}
              setSelectedTripId={setSelectedTripId}
              liveTripDetails={displayedLiveTripDetails}
              onRefresh={() => {
                if (activeTripId) {
                  void refreshTripLifecycle(activeTripId);
                }
              }}
            />
          )}

          {activeTab === "buses" && (
            <BusesTab
              buses={buses}
              trips={trips}
              onOpenModal={() => {
                setEditingBusId(null);
                setNewBus({
                  plateNumber: "",
                  seatedCapacity: 20,
                  standingCapacity: 8,
                  status: "ACTIVE",
                });
                setShowBusModal(true);
              }}
              onEditBus={(bus) => {
                setEditingBusId(bus.id);
                setNewBus({
                  plateNumber: bus.plateNumber,
                  seatedCapacity: bus.seatedCapacity,
                  standingCapacity: bus.standingCapacity,
                  status: bus.status,
                });
                setShowBusModal(true);
              }}
              onRetireBus={handleRetireBus}
            />
          )}

          {activeTab === "stops" && (
            <StopsTab
              stops={stops}
              onCreate={() => handleCreateStop()}
              onEdit={handleCreateStop}
              onDeactivate={handleDeactivateStop}
            />
          )}

          {activeTab === "routes" && (
            <RoutesTab
              routes={routes}
              lines={lines}
              onOpenModal={() => {
                setEditingRouteId(null);
                setNewRoute({
                  lineId: lines[0]?.id ?? "",
                  direction: "OUTBOUND",
                  name: "",
                  routeStops: [
                    { stopId: "", travelDurationToNextMinutes: 10 },
                    { stopId: "", travelDurationToNextMinutes: null },
                  ],
                });
                setShowRouteModal(true);
              }}
              onEditRoute={(route) => {
                setEditingRouteId(route.id);
                setNewRoute({
                  lineId: route.lineId,
                  direction: route.direction,
                  name: route.name,
                  routeStops: route.routeStops.map((item: any) => ({
                    stopId: item.stop.id,
                    travelDurationToNextMinutes: item.travelDurationToNextMinutes,
                  })),
                });
                setShowRouteModal(true);
              }}
              onDeactivateRoute={handleDeactivateRoute}
            />
          )}

          {activeTab === "trips" && (
            <TripsTab
              initialReviewOnly={reviewOnly}
              blocks={serviceBlocks}
              isDriverPortal={false}
              trips={trips}
              onOpenModal={() => {
                setEditingTripId(null);
                setNewTrip({
                  lineId: lines[0]?.id ?? "",
                  routeId: "",
                  busId: "",
                  driverId: "",
                  blockId: "",
                  departureTime: "",
                });
                setShowTripModal(true);
              }}
              onOpenBulk={() => {
                setBulkPreview(null);
                setShowBulkModal(true);
              }}
              onCreateBlock={() => {
                setNewBlock({ code: "", serviceDate: "", busId: "" });
                setShowBlockModal(true);
              }}
              onEditTrip={(trip) => {
                setEditingTripId(trip.id);
                setEditingDeparture(isoToMytLocalDateTime(trip.departureTime));
                setAssignmentReason("");
                setNewTrip({
                  lineId: trip.lineId,
                  routeId: trip.routeId,
                  busId: trip.busId,
                  driverId: trip.driverId || "",
                  blockId: trip.blockId || "",
                  departureTime: isoToMytLocalDateTime(trip.departureTime),
                });
                setShowTripModal(true);
              }}
              onCancelTrip={handleCancelTrip}
              onCorrectArrival={(tripId, stop) => {
                setArrivalReason("");
                setArrivalCorrection({ tripId, ...stop });
              }}
              onConfirmService={(trip) => {
                setConfirmServiceTrip(trip.id);
                setServiceTime("");
                setServiceReason("");
              }}
            />
          )}

          {activeTab === "drivers" && (
            <DriversTab drivers={drivers} onCreate={() => handleDriver()} onEdit={handleDriver} />
          )}

          {activeTab === "students" && <StudentsTab />}

          {activeTab === "appeals" && (
            <AppealsTab
              appeals={appeals}
              selectedAppeal={selectedAppeal}
              setSelectedAppeal={setSelectedAppeal}
              adminComment={adminComment}
              setAdminComment={setAdminComment}
              onReviewAppeal={handleReviewAppeal}
              isReviewing={isSubmitting}
            />
          )}

          {activeTab === "analytics" && <AnalyticsTab />}
        </main>
      </div>

      {/* CREATE BUS MODAL */}
      {showBusModal && (
        <Modal
          isOpen
          onClose={() => setShowBusModal(false)}
          title={editingBusId ? "Edit Bus" : "Add bus to fleet"}
          maxWidth="md"
        >
          <form onSubmit={handleCreateBus} className="admin-form">
            <div>
              <label
                htmlFor="bus-plate-number"
                className="block text-xs font-bold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Plate Number
              </label>
              <input
                id="bus-plate-number"
                type="text"
                required
                placeholder="e.g. TAR-1004"
                value={newBus.plateNumber}
                onChange={(e) => setNewBus({ ...newBus, plateNumber: e.target.value })}
                className="input-field"
              />
            </div>
            {editingBusId && (
              <div>
                <label
                  htmlFor="bus-fleet-status"
                  className="block text-xs font-bold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Fleet Status
                </label>
                <select
                  id="bus-fleet-status"
                  value={newBus.status}
                  onChange={(e) => setNewBus({ ...newBus, status: e.target.value })}
                  className="input-field"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                </select>
                <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>
                  Maintenance or retirement cancels future NOT_STARTED Trips through the central cancellation
                  workflow.
                </p>
              </div>
            )}
            <div>
              <label
                htmlFor="bus-seated-capacity"
                className="block text-xs font-bold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Seated Capacity
              </label>
              <input
                id="bus-seated-capacity"
                type="number"
                required
                min={1}
                value={newBus.seatedCapacity}
                onChange={(e) =>
                  setNewBus({
                    ...newBus,
                    seatedCapacity: parseInt(e.target.value) || 20,
                  })
                }
                className="input-field"
              />
            </div>
            <div>
              <label
                htmlFor="bus-standing-capacity"
                className="block text-xs font-bold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Standing Capacity
              </label>
              <input
                id="bus-standing-capacity"
                type="number"
                required
                min={0}
                value={newBus.standingCapacity}
                onChange={(e) =>
                  setNewBus({
                    ...newBus,
                    standingCapacity: Math.max(0, parseInt(e.target.value) || 0),
                  })
                }
                className="input-field"
              />
            </div>
            {editingBusId && newBus.status !== "ACTIVE" && pendingBusTrips(editingBusId).length > 0 && (
              <section>
                <p>
                  Saving cancels the listed trips. Close this form and reassign them first to keep them in
                  service.
                </p>
                <ul>
                  {pendingBusTrips(editingBusId).map((trip: any) => (
                    <li key={trip.id}>
                      {trip.routeName} · {formatMytDateTime(trip.departureTime)} MYT
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="admin-form-actions">
              <button type="button" onClick={() => setShowBusModal(false)} className="btn-ghost text-xs">
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className="btn-primary text-xs">
                {isSubmitting ? "Saving…" : editingBusId ? "Save Bus" : "Create Bus"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* CREATE ROUTE MODAL */}
      {showRouteModal && (
        <Modal
          isOpen
          onClose={() => setShowRouteModal(false)}
          title={editingRouteId ? "Edit Route" : "Add route"}
          description="Ordered stops and travel durations define the route topology."
          maxWidth="md"
        >
          <form onSubmit={handleCreateRoute} className="admin-form">
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="block text-xs font-bold mb-1.5">Service Line</span>
                <select
                  required
                  value={newRoute.lineId}
                  onChange={(event) => setNewRoute({ ...newRoute, lineId: event.target.value })}
                  className="input-field"
                >
                  <option value="">Select Service Line</option>
                  {lines.map((line) => (
                    <option key={line.id} value={line.id}>
                      {line.code} · {line.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="block text-xs font-bold mb-1.5">Direction</span>
                <select
                  required
                  value={newRoute.direction}
                  onChange={(event) =>
                    setNewRoute({
                      ...newRoute,
                      direction: event.target.value as "OUTBOUND" | "INBOUND",
                    })
                  }
                  className="input-field"
                >
                  <option value="OUTBOUND">OUTBOUND</option>
                  <option value="INBOUND">INBOUND</option>
                </select>
              </label>
            </div>
            <div>
              <label
                htmlFor="route-name"
                className="block text-xs font-bold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Route Name
              </label>
              <input
                id="route-name"
                type="text"
                required
                placeholder="Example: Campus → Residence"
                value={newRoute.name}
                onChange={(e) => setNewRoute({ ...newRoute, name: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <p className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Ordered Stops and Travel Time to Next Stop
              </p>
              <div className="space-y-2">
                {newRoute.routeStops.map((routeStop, index) => (
                  <div key={index} className="grid grid-cols-[1fr_8rem] gap-2">
                    <select
                      aria-label={`Stop ${index + 1}`}
                      required
                      value={routeStop.stopId}
                      onChange={(e) =>
                        setNewRoute({
                          ...newRoute,
                          routeStops: newRoute.routeStops.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, stopId: e.target.value } : item,
                          ),
                        })
                      }
                      className="input-field"
                    >
                      <option value="">Select stop</option>
                      {stops.map((stop) => (
                        <option key={stop.id} value={stop.id}>
                          {stop.code} · {stop.name}
                        </option>
                      ))}
                    </select>
                    {index < newRoute.routeStops.length - 1 ? (
                      <input
                        type="number"
                        min={1}
                        required
                        aria-label={`Travel minutes from stop ${index + 1}`}
                        value={routeStop.travelDurationToNextMinutes ?? 1}
                        onChange={(e) =>
                          setNewRoute({
                            ...newRoute,
                            routeStops: newRoute.routeStops.map((item, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...item,
                                    travelDurationToNextMinutes: Math.max(1, parseInt(e.target.value) || 1),
                                  }
                                : item,
                            ),
                          })
                        }
                        className="input-field"
                        title="Minutes to next stop"
                      />
                    ) : (
                      <div className="input-field text-xs flex items-center">Final stop</div>
                    )}
                  </div>
                ))}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={newRoute.routeStops.length >= 5}
                    onClick={() =>
                      setNewRoute({
                        ...newRoute,
                        routeStops: [
                          ...newRoute.routeStops.slice(0, -1).map((item) => ({
                            ...item,
                            travelDurationToNextMinutes: item.travelDurationToNextMinutes ?? 10,
                          })),
                          {
                            ...newRoute.routeStops[newRoute.routeStops.length - 1],
                            travelDurationToNextMinutes: 10,
                          },
                          { stopId: "", travelDurationToNextMinutes: null },
                        ],
                      })
                    }
                    className="btn-ghost text-xs"
                  >
                    Add Stop
                  </button>
                  <button
                    type="button"
                    disabled={newRoute.routeStops.length <= 2}
                    onClick={() =>
                      setNewRoute({
                        ...newRoute,
                        routeStops: newRoute.routeStops.slice(0, -1).map((item, itemIndex, items) => ({
                          ...item,
                          travelDurationToNextMinutes:
                            itemIndex === items.length - 1 ? null : item.travelDurationToNextMinutes,
                        })),
                      })
                    }
                    className="btn-ghost text-xs"
                  >
                    Remove Last
                  </button>
                </div>
              </div>
            </div>
            <div className="admin-form-actions">
              <button type="button" onClick={() => setShowRouteModal(false)} className="btn-ghost text-xs">
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className="btn-primary text-xs">
                {isSubmitting ? "Saving…" : editingRouteId ? "Save Route" : "Create Route"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* SCHEDULE TRIP MODAL */}
      {showTripModal && (
        <Modal
          isOpen
          onClose={() => setShowTripModal(false)}
          title={editingTripId ? "Reschedule / reassign Trip" : "Schedule new Trip"}
          maxWidth="md"
        >
          <form onSubmit={handleCreateTrip} className="admin-form">
            {[
              {
                label: "Service Line",
                key: "lineId",
                opts: lines.map((line: any) => ({
                  v: line.id,
                  l: `${line.code} · ${line.name}`,
                })),
                ph: "Select Service Line",
                req: true,
              },
              {
                label: "Direction / Route",
                key: "routeId",
                opts: routes
                  .filter((route: any) => route.lineId === newTrip.lineId)
                  .map((route: any) => ({
                    v: route.id,
                    l: `${route.direction} · ${route.name}`,
                  })),
                ph: "Select Directional Route",
                req: true,
              },
              {
                label: "Bus",
                key: "busId",
                opts: buses
                  .filter((b: any) => b.status === "ACTIVE")
                  .map((b: any) => ({
                    v: b.id,
                    l: `${b.plateNumber} (${b.seatedCapacity} seated, ${b.standingCapacity} standing)`,
                  })),
                ph: "Select Bus",
                req: true,
              },
              {
                label: "Driver",
                key: "driverId",
                opts: drivers.map((d: any) => ({
                  v: d.id,
                  l: `${d.name} (${d.email})`,
                })),
                ph: "Assign Driver (Optional)",
                req: false,
              },
              {
                label: "ServiceBlock",
                key: "blockId",
                opts: serviceBlocks.map((block: any) => ({
                  v: block.id,
                  l: `${block.code} · ${block.busPlateNumber} · ${formatMytDate(block.serviceDate, { day: "numeric", month: "short", year: "numeric" })}`,
                })),
                ph: "No ServiceBlock",
                req: false,
              },
            ].map(({ label, key, opts, ph, req }) => (
              <div key={key}>
                <label
                  htmlFor={`trip-${key}`}
                  className="block text-xs font-bold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {label}
                </label>
                <select
                  id={`trip-${key}`}
                  required={req}
                  disabled={Boolean(
                    (editingTripId && ["lineId", "routeId", "blockId"].includes(key)) ||
                      (key === "busId" && newTrip.blockId && !editingTripId),
                  )}
                  value={(newTrip as any)[key]}
                  onChange={(e) => {
                    if (key === "lineId") {
                      setNewTrip({ ...newTrip, lineId: e.target.value, routeId: "" });
                      return;
                    }
                    if (key === "blockId") {
                      const block = serviceBlocks.find((item: any) => item.id === e.target.value);
                      setNewTrip({
                        ...newTrip,
                        blockId: e.target.value,
                        busId: block?.busId ?? newTrip.busId,
                      });
                      return;
                    }
                    setNewTrip({ ...newTrip, [key]: e.target.value });
                  }}
                  className="input-field"
                >
                  <option value="">{ph}</option>
                  {opts.map((o: any) => (
                    <option key={o.v} value={o.v}>
                      {o.l}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            <div>
              <label
                htmlFor="trip-departure-time"
                className="block text-xs font-bold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Departure Time
              </label>
              <input
                id="trip-departure-time"
                type="datetime-local"
                required
                value={newTrip.departureTime}
                onChange={(e) => setNewTrip({ ...newTrip, departureTime: e.target.value })}
                className="input-field"
              />
            </div>

            {editingTripId && (
              <label className="block text-xs">
                Reassignment reason
                <input
                  className="input-field"
                  value={assignmentReason}
                  onChange={(event) => setAssignmentReason(event.target.value)}
                  maxLength={240}
                />
              </label>
            )}
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Intermediate and final times are derived from the Route travel-time offsets. A selected
              ServiceBlock locks the Trip to that Block&apos;s Bus and assigns the next sequence
              automatically.
            </p>

            <div className="admin-form-actions">
              <button type="button" onClick={() => setShowTripModal(false)} className="btn-ghost text-xs">
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className="btn-primary text-xs">
                {isSubmitting ? "Saving…" : editingTripId ? "Save Schedule" : "Schedule Trip"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <Modal
        isOpen={arrivalCorrection !== null}
        title="Correct recorded arrival"
        onClose={() => setArrivalCorrection(null)}
      >
        {arrivalCorrection && (
          <form
            className="admin-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (isSubmitting) return;
              setIsSubmitting(true);
              try {
                await mutateSimple(`/api/trips/${arrivalCorrection.tripId}/progress`, "POST", {
                  action: "CORRECT_ARRIVAL",
                  stopId: arrivalCorrection.id,
                  expectedArrival: arrivalCorrection.actualArrival,
                  confirmed: true,
                  reason: arrivalReason,
                });
                setArrivalCorrection(null);
                await fetchTrips();
                toast.success("Arrival corrected. The original event was retained in the audit history.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Correction failed");
              } finally {
                setIsSubmitting(false);
              }
            }}
          >
            <p>
              {arrivalCorrection.stopName} · {formatMytDateTime(arrivalCorrection.actualArrival)} MYT
            </p>
            <p>
              Confirm that this arrival was recorded in error. You can reverse it only if passenger records
              are unaffected.
            </p>
            <label>
              Reason
              <textarea
                className="input-field"
                required
                minLength={10}
                maxLength={300}
                value={arrivalReason}
                onChange={(event) => setArrivalReason(event.target.value)}
              />
            </label>
            <label>
              <input type="checkbox" required /> I confirm this was a mistaken arrival
            </label>
            <button className="btn-primary" type="submit" disabled={isSubmitting}>
              Confirm arrival correction
            </button>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={confirmServiceTrip !== null}
        title="Confirm continuing service"
        onClose={() => setConfirmServiceTrip(null)}
      >
        <form
          className="admin-form"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              await mutateSimple(`/api/trips/${confirmServiceTrip}/progress`, "POST", {
                action: "CONFIRM_SERVICE",
                serviceTime: mytLocalDateTimeToIso(serviceTime),
                reason: serviceReason,
              });
              setConfirmServiceTrip(null);
              await fetchTrips();
              toast.success("Continuing service confirmed");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Confirmation failed");
            }
          }}
        >
          <label>
            Expected service start (MYT)
            <input
              className="input-field"
              type="datetime-local"
              required
              value={serviceTime}
              onChange={(event) => setServiceTime(event.target.value)}
            />
          </label>
          <label>
            Reason
            <input
              className="input-field"
              required
              minLength={3}
              maxLength={300}
              value={serviceReason}
              onChange={(event) => setServiceReason(event.target.value)}
            />
          </label>
          <button className="btn-primary" type="submit">
            Confirm service
          </button>
        </form>
      </Modal>

      {showBulkModal && (
        <Modal
          isOpen
          onClose={() => setShowBulkModal(false)}
          title="Generate timetable"
          description="Preview resource conflicts and continuity warnings before normal Trip records are created."
          maxWidth="lg"
        >
          <form onSubmit={handleBulkPreview} className="admin-form">
            <label>
              <span>Directional Route</span>
              <select
                required
                className="input-field"
                value={bulkInput.routeId}
                onChange={(event) => setBulkInput({ ...bulkInput, routeId: event.target.value })}
              >
                <option value="">Select Route</option>
                {routes.map((route: any) => (
                  <option key={route.id} value={route.id}>
                    {route.lineCode} · {route.direction} · {route.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span>First service date</span>
                <input
                  required
                  type="date"
                  className="input-field"
                  value={bulkInput.serviceDateFrom}
                  onChange={(event) => setBulkInput({ ...bulkInput, serviceDateFrom: event.target.value })}
                />
              </label>
              <label>
                <span>Last service date</span>
                <input
                  required
                  type="date"
                  className="input-field"
                  value={bulkInput.serviceDateTo}
                  onChange={(event) => setBulkInput({ ...bulkInput, serviceDateTo: event.target.value })}
                />
              </label>
              <label>
                <span>Start time (MYT)</span>
                <input
                  required
                  type="time"
                  className="input-field"
                  value={bulkInput.startTime}
                  onChange={(event) => setBulkInput({ ...bulkInput, startTime: event.target.value })}
                />
              </label>
              <label>
                <span>End time (MYT)</span>
                <input
                  required
                  type="time"
                  className="input-field"
                  value={bulkInput.endTime}
                  onChange={(event) => setBulkInput({ ...bulkInput, endTime: event.target.value })}
                />
              </label>
            </div>
            <label>
              <span>Headway (minutes)</span>
              <input
                required
                min={5}
                max={240}
                type="number"
                className="input-field"
                value={bulkInput.headwayMinutes}
                onChange={(event) =>
                  setBulkInput({ ...bulkInput, headwayMinutes: Number(event.target.value) })
                }
              />
            </label>
            <fieldset>
              <legend className="text-xs font-bold mb-2">Weekdays (none selects every day)</legend>
              <div className="flex flex-wrap gap-3">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => (
                  <label key={day} className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={bulkInput.weekdays.includes(index)}
                      onChange={() =>
                        setBulkInput({
                          ...bulkInput,
                          weekdays: bulkInput.weekdays.includes(index)
                            ? bulkInput.weekdays.filter((item) => item !== index)
                            : [...bulkInput.weekdays, index],
                        })
                      }
                    />
                    {day}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-xs font-bold mb-2">Bus rotation</legend>
              <div className="grid grid-cols-2 gap-2">
                {buses
                  .filter((bus: any) => bus.status === "ACTIVE")
                  .map((bus: any) => (
                    <label key={bus.id} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={bulkInput.busIds.includes(bus.id)}
                        onChange={() =>
                          setBulkInput({
                            ...bulkInput,
                            busIds: bulkInput.busIds.includes(bus.id)
                              ? bulkInput.busIds.filter((id) => id !== bus.id)
                              : [...bulkInput.busIds, bus.id],
                          })
                        }
                      />
                      {bus.plateNumber}
                    </label>
                  ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-xs font-bold mb-2">Driver rotation (optional)</legend>
              <div className="grid grid-cols-2 gap-2">
                {drivers.map((driver: any) => (
                  <label key={driver.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={bulkInput.driverIds.includes(driver.id)}
                      onChange={() =>
                        setBulkInput({
                          ...bulkInput,
                          driverIds: bulkInput.driverIds.includes(driver.id)
                            ? bulkInput.driverIds.filter((id) => id !== driver.id)
                            : [...bulkInput.driverIds, driver.id],
                        })
                      }
                    />
                    {driver.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              <span>ServiceBlock (optional; single date and matching Bus)</span>
              <select
                className="input-field"
                value={bulkInput.blockId}
                onChange={(event) => setBulkInput({ ...bulkInput, blockId: event.target.value })}
              >
                <option value="">No ServiceBlock</option>
                {serviceBlocks.map((block: any) => (
                  <option key={block.id} value={block.id}>
                    {block.code} · {block.busPlateNumber}
                  </option>
                ))}
              </select>
            </label>
            {bulkPreview && (
              <section className="rounded-xl border border-[var(--border)] p-3 space-y-2" aria-live="polite">
                <strong>
                  {bulkPreview.entries.length} proposed departures ·{" "}
                  {bulkPreview.canConfirm ? "ready to confirm" : "resolve failures first"}
                </strong>
                <div className="max-h-52 overflow-auto space-y-1">
                  {bulkPreview.entries.map((entry: any) => (
                    <div key={entry.key} className="text-xs flex justify-between gap-3">
                      <span>
                        {formatMytDate(entry.departureTime)} {formatMytTime(entry.departureTime)} ·{" "}
                        {entry.busPlateNumber} · {entry.driverName}
                      </span>
                      <span
                        className={
                          entry.errors.length
                            ? "text-red-400"
                            : entry.warnings.some((warning: any) => warning.status !== "CONTINUOUS_OK")
                              ? "text-amber-400"
                              : "text-emerald-400"
                        }
                      >
                        {entry.errors.length
                          ? entry.errors.join(", ")
                          : entry.warnings
                              .filter((warning: any) => warning.status !== "CONTINUOUS_OK")
                              .map((warning: any) => warning.status)
                              .join(", ") || "VALID"}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <div className="admin-form-actions">
              <button type="button" className="btn-ghost" onClick={() => setShowBulkModal(false)}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || bulkInput.busIds.length === 0}
                className="btn-secondary"
              >
                {isSubmitting ? "Checking…" : "Preview"}
              </button>
              {bulkPreview?.canConfirm && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  className="btn-primary"
                  onClick={() => void handleBulkConfirm()}
                >
                  Confirm {bulkPreview.entries.length} Trips
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {showBlockModal && (
        <Modal
          isOpen
          onClose={() => setShowBlockModal(false)}
          title="Create ServiceBlock"
          description="Group consecutive Trips that use the same physical Bus. Drivers remain assigned per Trip."
          maxWidth="sm"
        >
          <form onSubmit={handleCreateBlock} className="admin-form">
            <label>
              <span>Block code</span>
              <input
                required
                className="input-field"
                placeholder="BLOCK-001"
                value={newBlock.code}
                onChange={(event) => setNewBlock({ ...newBlock, code: event.target.value })}
              />
            </label>
            <label>
              <span>Service date</span>
              <input
                required
                type="date"
                className="input-field"
                value={newBlock.serviceDate}
                onChange={(event) => setNewBlock({ ...newBlock, serviceDate: event.target.value })}
              />
            </label>
            <label>
              <span>Bus</span>
              <select
                required
                className="input-field"
                value={newBlock.busId}
                onChange={(event) => setNewBlock({ ...newBlock, busId: event.target.value })}
              >
                <option value="">Select Bus</option>
                {buses
                  .filter((bus: any) => bus.status === "ACTIVE")
                  .map((bus: any) => (
                    <option key={bus.id} value={bus.id}>
                      {bus.plateNumber}
                    </option>
                  ))}
              </select>
            </label>
            <div className="admin-form-actions">
              <button type="button" className="btn-ghost" onClick={() => setShowBlockModal(false)}>
                Cancel
              </button>
              <button className="btn-primary" disabled={isSubmitting}>
                {isSubmitting ? "Creating…" : "Create ServiceBlock"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <Modal
        isOpen={stopForm !== null}
        onClose={() => setStopForm(null)}
        title={stopForm?.id ? "Edit stop" : "Add stop"}
        maxWidth="sm"
      >
        {stopForm && (
          <form onSubmit={submitStop} className="admin-form">
            <label>
              <span>Stable stop code</span>
              <input
                className="input-field"
                required
                value={stopForm.code}
                onChange={(event) => setStopForm({ ...stopForm, code: event.target.value })}
              />
            </label>
            <label>
              <span>Display name</span>
              <input
                className="input-field"
                required
                value={stopForm.name}
                onChange={(event) => setStopForm({ ...stopForm, name: event.target.value })}
              />
            </label>
            <div className="admin-form-grid">
              <label>
                <span>Latitude</span>
                <input
                  className="input-field tabular-nums"
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  required
                  value={stopForm.latitude}
                  onChange={(event) => setStopForm({ ...stopForm, latitude: event.target.value })}
                />
              </label>
              <label>
                <span>Longitude</span>
                <input
                  className="input-field tabular-nums"
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  required
                  value={stopForm.longitude}
                  onChange={(event) => setStopForm({ ...stopForm, longitude: event.target.value })}
                />
              </label>
            </div>
            <div className="admin-form-actions">
              <button type="button" className="btn-ghost" onClick={() => setStopForm(null)}>
                Cancel
              </button>
              <button className="btn-primary" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : "Save stop"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={driverForm !== null}
        onClose={() => setDriverForm(null)}
        title={driverForm?.id ? "Edit driver" : "Add driver"}
        maxWidth="sm"
      >
        {driverForm && (
          <form onSubmit={submitDriver} className="admin-form">
            <label>
              <span>Driver name</span>
              <input
                className="input-field"
                required
                value={driverForm.name}
                onChange={(event) => setDriverForm({ ...driverForm, name: event.target.value })}
              />
            </label>
            <label>
              <span>Email</span>
              <input
                className="input-field"
                type="email"
                required
                value={driverForm.email}
                onChange={(event) => setDriverForm({ ...driverForm, email: event.target.value })}
              />
            </label>
            {!driverForm.id && (
              <label>
                <span>Temporary password</span>
                <input
                  className="input-field"
                  type="password"
                  minLength={8}
                  required
                  value={driverForm.password}
                  onChange={(event) =>
                    setDriverForm({
                      ...driverForm,
                      password: event.target.value,
                    })
                  }
                />
                <small>At least 8 characters with upper/lowercase and a number.</small>
              </label>
            )}
            <div className="admin-form-actions">
              <button type="button" className="btn-ghost" onClick={() => setDriverForm(null)}>
                Cancel
              </button>
              <button className="btn-primary" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : "Save driver"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={cancelTripTarget !== null}
        onClose={() => setCancelTripTarget(null)}
        title={cancelTripTarget?.status === "NOT_STARTED" ? "Cancel trip" : "End this service"}
        description={
          cancelTripTarget
            ? `${cancelTripTarget.routeName} · ${cancelTripTarget.busPlateNumber} · ${formatMytTime(cancelTripTarget.departureTime)} MYT`
            : undefined
        }
        maxWidth="sm"
      >
        <form onSubmit={submitCancelTrip} className="admin-form">
          <p>
            Open passenger requests will close and affected students will be notified. Active riders receive
            an interruption outcome. Completed journeys remain in history.
          </p>
          <label>
            <input type="checkbox" required /> I confirm the listed service should end
          </label>
          <label>
            <span>Cancellation reason</span>
            <textarea
              className="input-field"
              rows={4}
              required
              value={cancelTripReason}
              onChange={(event) => setCancelTripReason(event.target.value)}
            />
          </label>
          <div className="admin-form-actions">
            <button type="button" className="btn-ghost" onClick={() => setCancelTripTarget(null)}>
              Keep Trip
            </button>
            <button className="btn-danger" disabled={isSubmitting}>
              {isSubmitting ? "Cancelling…" : "Cancel Trip"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={destructiveTarget !== null}
        onClose={() => setDestructiveTarget(null)}
        onConfirm={() => void confirmDestructive()}
        title={
          destructiveTarget?.kind === "bus"
            ? "Retire bus?"
            : destructiveTarget?.kind === "route"
              ? "Deactivate route?"
              : "Deactivate stop?"
        }
        message={
          destructiveTarget?.kind === "bus"
            ? `Retire ${destructiveTarget.item.plateNumber}? Affected trips: ${
                pendingBusTrips(destructiveTarget.item.id)
                  .map((trip: any) => `${trip.routeName} (${formatMytDateTime(trip.departureTime)} MYT)`)
                  .join(", ") || "none"
              }. Use Timetable to reassign affected trips before confirming.`
            : destructiveTarget?.kind === "route"
              ? `Deactivate ${destructiveTarget.item.name}? Existing Trips are not rewritten.`
              : destructiveTarget
                ? `Deactivate ${destructiveTarget.item.code}? Historical Trip snapshots remain readable.`
                : ""
        }
        confirmText={destructiveTarget?.kind === "bus" ? "Retire bus" : "Deactivate"}
        cancelText="Go back"
        isDestructive
      />
    </div>
  );
}
