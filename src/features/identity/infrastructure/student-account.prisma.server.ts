import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/db/prisma.server";
import { productPolicy } from "@/shared/config/policies";
import { reconcileCredit } from "@/shared/db/student-credit.server";
import { forbidden, notFound } from "@/shared/application/application-error";

export async function setStudentAccountStatus(actor: { userId: string; role: string }, studentId: string, active: boolean, reason: string) {
  if (actor.role !== "ADMIN") throw forbidden("Admin role required");
  return prisma.$transaction(async (transaction) => {
    const operator = await transaction.user.findFirst({ where: { id: actor.userId, role: "ADMIN", disabledAt: null }, select: { id: true } });
    if (!operator) throw forbidden("Active Admin account required");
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
    await transaction.studentAccountStatusHistory.create({ data: { studentId, actorId: operator.id, active, reason, createdAt: now } });
    return { id: studentId, active };
  });
}

export async function listStudentAccounts(actor: { role: string }, query: string, page: number) {
  if (actor.role !== "ADMIN") throw forbidden("Admin role required");
  const pageSize = 20;
  const students = await prisma.user.findMany({
    where: { role: "STUDENT", ...(query && { OR: [
      { name: { contains: query, mode: "insensitive" } },
      { studentId: { contains: query, mode: "insensitive" } },
    ] }) },
    orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
    select: { id: true, name: true, studentId: true, disabledAt: true, creditScore: true },
  });
  return { students: students.slice(0, pageSize), page, hasNextPage: students.length > pageSize };
}

export async function readStudentAccount(actor: { role: string }, id: string) {
  if (actor.role !== "ADMIN") throw forbidden("Admin role required");
  return prisma.$transaction(async (transaction) => {
    const credit = await reconcileCredit(transaction, id, new Date(), productPolicy);
    const student = await transaction.user.findFirst({ where: { id, role: "STUDENT" }, select: {
      id: true, name: true, studentId: true, creditScore: true, disabledAt: true, accountStatusReason: true,
      bookings: { take: 12, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: {
        id: true, status: true, outcomeReason: true, boardingTripStop: { select: { stopName: true, plannedDeparture: true } },
        dropOffTripStop: { select: { stopName: true } }, tripSeat: { select: { seatNumber: true } },
      } },
      walkInJourneys: { take: 12, orderBy: [{ boardedAt: "desc" }, { id: "desc" }], select: {
        id: true, status: true, outcomeReason: true, boardedAt: true, boardingTripStop: { select: { stopName: true } }, dropOffTripStop: { select: { stopName: true } },
      } },
      penalties: { take: 12, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: {
        id: true, reason: true, status: true, creditPointsDeducted: true, createdAt: true, appeal: { select: { status: true, reason: true, adminComment: true } },
      } },
      creditAdjustments: { take: 15, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], select: { id: true, reason: true, points: true, balance: true, occurredAt: true } },
      studentStatusHistory: { take: 12, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, active: true, reason: true, createdAt: true, actor: { select: { name: true } } } },
    } });
    if (!student) throw notFound("Student account not found");
    return { ...student, nextRecoveryAt: credit?.nextRecoveryAt ?? null, reservationEligible: !student.disabledAt && student.creditScore >= productPolicy.bookingRestrictionBelowCredit };
  });
}
