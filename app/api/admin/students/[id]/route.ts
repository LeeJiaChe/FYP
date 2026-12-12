import { getUserFromToken } from "@/lib/auth";
import { readStudentAccount } from "@/features/identity/server";
import { unauthenticated } from "@/shared/application/application-error";
import { handleRoute } from "@/shared/http/handle-route.server";
import { uuidSchema } from "@/shared/types/uuid";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(request, async () => {
    const user = await getUserFromToken();
    if (!user) throw unauthenticated();
    const { id } = await params;
    return { body: await readStudentAccount(user, uuidSchema.parse(id)), headers: { "Cache-Control": "no-store" } };
  });
}
