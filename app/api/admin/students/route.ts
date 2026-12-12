import { z } from "zod";
import { getUserFromToken } from "@/lib/auth";
import { listStudentAccounts } from "@/features/identity/server";
import { unauthenticated } from "@/shared/application/application-error";
import { handleRoute } from "@/shared/http/handle-route.server";

const querySchema = z.object({ q: z.string().trim().max(100), page: z.coerce.number().int().min(1).max(500) });

export function GET(request: Request) {
  return handleRoute(request, async () => {
    const user = await getUserFromToken();
    if (!user) throw unauthenticated();
    const params = new URL(request.url).searchParams;
    const { q, page } = querySchema.parse({ q: params.get("q") ?? "", page: params.get("page") ?? "1" });
    return { body: await listStudentAccounts(user, q, page), headers: { "Cache-Control": "no-store" } };
  });
}
