import "server-only";

import { Prisma } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

type Journey = {
  tripId: string;
  start: Date;
  end: Date;
};

export async function lockPassengerRecords(transaction: Transaction, ids: readonly string[]) {
  if (!ids.length) return;
  await transaction.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join([...new Set(ids)])})
    ORDER BY "id" FOR NO KEY UPDATE
  `;
}

export async function findPassengerEntitlementConflict(
  transaction: Transaction,
  studentId: string,
  journey: Journey,
): Promise<"SAME_TRIP" | "PLANNED_OVERLAP" | null> {
  const tripWindow = {
    tripId: { not: journey.tripId },
    boardingTripStop: { plannedDeparture: { lt: journey.end } },
    dropOffTripStop: { plannedArrival: { gt: journey.start } },
  };
  const [reserved, standing] = await Promise.all([
    transaction.booking.findMany({
      where: { studentId, OR: [
        { tripId: journey.tripId, OR: [{ status: "CONFIRMED" }, { checkedInAt: { not: null } }] },
        { ...tripWindow, status: "CONFIRMED" },
      ] },
      select: { tripId: true },
    }),
    transaction.walkInJourney.findMany({
      where: { studentId, OR: [{ tripId: journey.tripId }, { ...tripWindow, status: "BOARDED" }] },
      select: { tripId: true },
    }),
  ]);
  const conflicts = [...reserved, ...standing];
  if (conflicts.some(({ tripId }) => tripId === journey.tripId)) return "SAME_TRIP";
  return conflicts.length ? "PLANNED_OVERLAP" : null;
}

export async function lockTripPassengerRecords(transaction: Transaction, tripId: string) {
  const [bookings, waiting] = await Promise.all([
    transaction.booking.findMany({ where: { tripId, status: "CONFIRMED" }, select: { studentId: true } }),
    transaction.waitlistEntry.findMany({ where: { tripId, status: "WAITING" }, select: { studentId: true } }),
  ]);
  await lockPassengerRecords(transaction, [...bookings, ...waiting].map(({ studentId }) => studentId));
}
