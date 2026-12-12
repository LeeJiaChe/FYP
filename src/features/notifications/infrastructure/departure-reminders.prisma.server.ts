import "server-only";

import { localStopEstimate } from "@/features/eta/public";
import { productPolicy } from "@/shared/config/policies";
import { prisma } from "@/shared/db/prisma.server";
import { originRequestsSuspended, originServiceState } from "@/shared/domain/origin-service";
import { formatMytTime } from "@/shared/time/operational-time";

const leadMs = 15 * 60_000;

export async function reconcileDepartureReminders(now: Date) {
  const candidates = await prisma.$queryRaw<Array<{ id: string; tripId: string }>>`
    SELECT b.id, b."tripId" FROM "Booking" b
    JOIN "TripStop" s ON s.id = b."boardingTripStopId"
    JOIN "Trip" t ON t.id = b."tripId"
    JOIN "User" u ON u.id = b."studentId"
    WHERE b.status = 'CONFIRMED' AND b."checkedInAt" IS NULL
      AND t.status IN ('NOT_STARTED', 'BOARDING', 'DEPARTED') AND u."disabledAt" IS NULL
      AND s."actualDeparture" IS NULL AND s."passedAt" IS NULL
      AND s."plannedDeparture" BETWEEN ${new Date(now.getTime() - 86_400_000)} AND ${new Date(now.getTime() + leadMs)}
      AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n."deduplicationKey" = 'departure-reminder:' || b.id)
    ORDER BY s."plannedDeparture" DESC, b.id LIMIT 150
  `;
  let sent = 0;
  for (const candidate of candidates) {
    sent += await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM "Trip" WHERE id = ${candidate.tripId} FOR UPDATE`;
      const booking = await transaction.booking.findUnique({
        where: { id: candidate.id }, select: {
          id: true, studentId: true, status: true, checkedInAt: true, student: { select: { disabledAt: true } },
          boardingTripStop: true, trip: { include: {
            tripStops: { orderBy: { position: "asc" } }, locationSamples: { orderBy: { recordedAt: "desc" }, take: 1 },
          } },
        },
      });
      if (!booking || booking.status !== "CONFIRMED" || booking.checkedInAt || booking.student.disabledAt) return 0;
      const { trip, boardingTripStop: stop } = booking;
      if (stop.actualDeparture || stop.passedAt || originRequestsSuspended(originServiceState(trip, now, productPolicy))) return 0;
      const stops = trip.tripStops.map((item) => ({ ...item, latitude: Number(item.latitude), longitude: Number(item.longitude) }));
      const sample = trip.locationSamples[0];
      const estimate = localStopEstimate({ ...trip, stops, sample: sample && { ...sample, latitude: Number(sample.latitude), longitude: Number(sample.longitude) } }, stops[stop.position]!, now, "boarding");
      if (!estimate || estimate.at < now || estimate.at.getTime() > now.getTime() + leadMs) return 0;
      const inserted = await transaction.notification.createMany({ data: [{
        userId: booking.studentId, type: "DEPARTURE_REMINDER", contextPath: "/student?view=journeys",
        deduplicationKey: `departure-reminder:${booking.id}`,
        message: `Your reserved shuttle at ${stop.stopName} is expected around ${formatMytTime(estimate.at)} MYT. Check service status before leaving.`,
      }], skipDuplicates: true });
      return inserted.count;
    });
  }
  return sent;
}
