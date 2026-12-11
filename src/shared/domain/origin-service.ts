import type { ProductPolicy } from "../config/policies";

export interface OriginService {
  readonly status: string;
  readonly departureTime: Date;
  readonly driverId: string | null;
  readonly serviceConfirmedFor: Date | null;
}

export function originServiceState(
  trip: OriginService,
  now: Date,
  policy: Pick<ProductPolicy, "boardingOpenLeadMs" | "originConfirmationGraceMs">,
) {
  if (trip.status !== "NOT_STARTED") return "OPERATING";
  const nowMs = now.getTime();
  if (nowMs >= (trip.serviceConfirmedFor ?? trip.departureTime).getTime() + policy.originConfirmationGraceMs) {
    return "SERVICE_UNCONFIRMED";
  }
  if (!trip.driverId && nowMs >= trip.departureTime.getTime() - policy.boardingOpenLeadMs) {
    return "AWAITING_STAFFING";
  }
  return trip.driverId ? "SCHEDULED" : "PENDING_STAFFING";
}

export function originRequestsSuspended(state: ReturnType<typeof originServiceState>) {
  return state === "SERVICE_UNCONFIRMED" || state === "AWAITING_STAFFING";
}
