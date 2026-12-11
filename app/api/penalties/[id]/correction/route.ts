import { z } from "zod";
import { getUserFromToken } from "@/lib/auth";
import { correctNoShowPenalty, penaltyIdSchema } from "@/features/penalties/server";
import { unauthenticated } from "@/shared/application/application-error";
import { handleRoute, parseJsonBody } from "@/shared/http/handle-route.server";

const correctionSchema = z.object({ reason: z.string().trim().min(10).max(1_000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(request, async () => {
    const user = await getUserFromToken();
    if (!user) throw unauthenticated();
    const { id } = await params;
    const { reason } = await parseJsonBody(request, correctionSchema);
    const result = await correctNoShowPenalty({ userId: user.userId, role: user.role }, penaltyIdSchema.parse(id), reason);
    return { body: result };
  });
}
