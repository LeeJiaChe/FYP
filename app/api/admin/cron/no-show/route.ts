import { reconcilePassengerRequests } from "@/features/boarding/server";
import { reconcileNoShows } from "@/features/penalties/server";
import { handleRoute } from "@/shared/http/handle-route.server";

export async function POST(request: Request) {
  return handleRoute(
    request,
    async () => {
      const results = await reconcileNoShows(request.headers.get("x-cron-secret"));
      return { body: { ...results, tripsReconciled: await reconcilePassengerRequests() } };
    },
    { originPolicy: "trusted-service" },
  );
}
