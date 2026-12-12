import "server-only";

import type { Prisma } from "@prisma/client";

export async function notifyTripChange(transaction: Prisma.TransactionClient, tripId: string, message: string) {
  const recipients = await transaction.user.findMany({ where: { OR: [
    { bookings: { some: { tripId, status: "CONFIRMED" } } },
    { waitlistEntries: { some: { tripId, status: "WAITING" } } },
    { walkInIntents: { some: { tripId, status: { in: ["PENDING", "REJECTED_FULL"] }, outcomeReason: null } } },
  ] }, select: { id: true } });
  if (recipients.length) await transaction.notification.createMany({ data: recipients.map(({ id }) => ({
    userId: id, type: "TRIP_UPDATED" as const, message, contextPath: "/student?view=journeys",
  })) });
}
