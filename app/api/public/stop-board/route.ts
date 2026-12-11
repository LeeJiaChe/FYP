import { z } from "zod";
import { handleRoute } from "@/shared/http/handle-route.server";
import { readStopBoard } from "@/features/stop-display/server";

const stopQuery = z.uuid().nullable();

export function GET(request: Request) {
  return handleRoute(request, async () => {
    const stopId = stopQuery.parse(new URL(request.url).searchParams.get("stopId"));
    return { body: await readStopBoard(stopId ?? undefined), headers: { "Cache-Control": "no-store" } };
  });
}
