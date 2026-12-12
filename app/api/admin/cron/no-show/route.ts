import { reconcilePassengerRequests } from "@/features/boarding/server";
import { reconcileNoShows } from "@/features/penalties/server";
import { reconcileDepartureReminders } from "@/features/notifications/server";
import { handleRoute } from "@/shared/http/handle-route.server";

export async function POST(request: Request) {
  return handleRoute(
    request,
    async () => {
      const results = await reconcileNoShows(request.headers.get("x-cron-secret"));
      const tripsReconciled = await reconcilePassengerRequests();
      return { body: { ...results, tripsReconciled, remindersSent: await reconcileDepartureReminders(new Date()) } };
    },
    { originPolicy: "trusted-service" },
  );
}
