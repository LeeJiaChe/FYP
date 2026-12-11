import { toMytServiceDateKey } from "@/shared/time/operational-time";
import type { ProductPolicy } from "@/shared/config/policies";

export interface BoardingStopProgress {
  readonly plannedDeparture: Date;
  readonly actualArrival: Date | null;
  readonly boardingStartedAt?: Date | null;
  readonly actualDeparture: Date | null;
  readonly passedAt: Date | null;
}

export type BoardableTripStatus =
  | "NOT_STARTED"
  | "BOARDING"
  | "DEPARTED"
  | "ARRIVED"
  | "CANCELLED";

export type BoardingEligibility =
  | { readonly allowed: true; readonly delayedWindow: boolean }
  | {
      readonly allowed: false;
      readonly reason:
        | "TRIP_NOT_BOARDING"
        | "STOP_NOT_CURRENT"
        | "STOP_LEFT"
        | "TOO_EARLY"
        | "WINDOW_CLOSED";
    };

export function evaluateBoardingEligibility(
  now: Date,
  tripStatus: BoardableTripStatus,
  stop: BoardingStopProgress,
): BoardingEligibility {
  if (tripStatus !== "BOARDING" && tripStatus !== "DEPARTED") {
    return { allowed: false, reason: "TRIP_NOT_BOARDING" };
  }
  if (stop.actualDeparture || stop.passedAt) {
    return { allowed: false, reason: "STOP_LEFT" };
  }
  const boardingStart = stop.boardingStartedAt ?? stop.actualArrival;
  if (!boardingStart || now < boardingStart) {
    return { allowed: false, reason: "STOP_NOT_CURRENT" };
  }

  return { allowed: true, delayedWindow: now > stop.plannedDeparture };
}

export function earliestNormalDeparture(stop: BoardingStopProgress, policy: ProductPolicy) {
  const boardingStart = stop.boardingStartedAt ?? stop.actualArrival;
  if (!boardingStart) return null;
  return new Date(Math.max(
    stop.plannedDeparture.getTime(),
    boardingStart.getTime() + policy.minimumBoardingDwellMs,
  ));
}

export function isWalkInIssuanceEligible(
  now: Date,
  tripStatus: BoardableTripStatus,
  stop: BoardingStopProgress,
  policy: ProductPolicy,
): boolean {
  if (stop.actualDeparture || stop.passedAt) return false;
  if (tripStatus === "ARRIVED" || tripStatus === "CANCELLED") return false;
  const active = tripStatus === "BOARDING" || tripStatus === "DEPARTED";
  if (active && stop.actualArrival) return true;
  if (now.getTime() >= stop.plannedDeparture.getTime() + policy.walkInStaleAfterMs) return false;
  if (active && now >= stop.plannedDeparture) return true;
  return toMytServiceDateKey(now) === toMytServiceDateKey(stop.plannedDeparture);
}
