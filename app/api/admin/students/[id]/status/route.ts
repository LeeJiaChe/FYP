import { z } from "zod";
import { getUserFromToken } from "@/lib/auth";
import { setStudentAccountStatus } from "@/features/identity/server";
import { unauthenticated } from "@/shared/application/application-error";
import { handleRoute, parseJsonBody } from "@/shared/http/handle-route.server";
import { uuidSchema } from "@/shared/types/uuid";

const statusSchema = z.object({ active: z.boolean(), reason: z.string().trim().min(3).max(300) });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(request, async () => {
    const user = await getUserFromToken();
    if (!user) throw unauthenticated();
    const { id } = await params;
    const { active, reason } = await parseJsonBody(request, statusSchema);
    const result = await setStudentAccountStatus({ userId: user.userId, role: user.role }, uuidSchema.parse(id), active, reason);
    return { body: result };
  });
}
