import { getUserFromToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { unauthenticated } from "@/shared/application/application-error";
import { handleRoute } from "@/shared/http/handle-route.server";
import { uuidSchema } from "@/shared/types/uuid";

export function GET(request: Request) {
  return handleRoute(request, async () => {
    const user = await getUserFromToken();
    if (!user) throw unauthenticated();
    const userId = user.userId;
    const cursor = uuidSchema.nullable().parse(new URL(request.url).searchParams.get("cursor"));
    const anchor = cursor ? await prisma.notification.findFirst({ where: { id: cursor, userId }, select: { id: true, createdAt: true } }) : null;
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId, ...(anchor && { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] }) },
        select: { id: true, type: true, message: true, contextPath: true, isRead: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21,
      }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);
    return { body: { notifications: items.slice(0, 20), unreadCount, nextCursor: items.length > 20 ? items[19]?.id : null }, headers: { "Cache-Control": "no-store" } };
  });
}
