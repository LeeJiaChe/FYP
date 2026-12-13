import { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import type { TripListItem } from "@/features/trips/contracts/trip-list.types";

export function useTrips(routeId?: string, driverId?: string) {
  const [trips, setTrips] = useState<TripListItem[]>([]);
  const [tripsFailed, setTripsFailed] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(true);

  const fetchTrips = useCallback(async () => {
    setLoadingTrips(true);
    try {
      let url = "/api/trips?";
      if (routeId) url += `routeId=${routeId}&`;
      if (driverId) url += `driverId=${driverId}&`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const nextTrips: TripListItem[] = data.trips || [];
        setTripsFailed(false);
        setTrips(nextTrips);
        return nextTrips;
      } else {
        setTripsFailed(true);
        const data = await res.json();
        toast.error(typeof data.error === "string" ? data.error : data.error?.message || "Failed to fetch trips");
      }
    } catch (error: unknown) {
      setTripsFailed(true);
      toast.error(error instanceof Error ? error.message : "Network error fetching trips");
    } finally {
      setLoadingTrips(false);
    }
  }, [routeId, driverId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void fetchTrips(), 0);
    return () => window.clearTimeout(timeout);
  }, [fetchTrips]);

  return { trips, tripsFailed, loadingTrips, fetchTrips, setTrips };
}
