import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/db/prisma.server";
import { forbidden, notFound } from "@/shared/application/application-error";

export async function setStudentAccountStatus(actor: { userId: string; role: string }, studentId: string, active: boolean, reason: string) {
  if (actor.role !== "ADMIN") throw forbidden("Admin role required");
  return prisma.$transaction(async (transaction) => {
    const [student] = await transaction.$queryRaw<Array<{ disabledAt: Date | null }>>`
      SELECT "disabledAt" FROM "User" WHERE "id" = ${studentId} AND "role" = 'STUDENT' FOR NO KEY UPDATE
    `;
    if (!student) throw notFound("Student account not found");
    const now = new Date();
    if (Boolean(student.disabledAt) === !active) return { id: studentId, active };
    await transaction.user.update({ where: { id: studentId }, data: {
      disabledAt: active ? null : now, accountStatusChangedById: actor.userId,
      accountStatusChangedAt: now, accountStatusReason: reason, sessionVersion: { increment: 1 },
    } satisfies Prisma.UserUpdateInput });
    return { id: studentId, active };
  });
}
