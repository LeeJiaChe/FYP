import "server-only";

import type { Prisma } from "@prisma/client";
import type { ProductPolicy } from "../config/policies";
import { lockPassengerRecords } from "./passenger-entitlement.server";

type Transaction = Prisma.TransactionClient;

export async function reconcileCredit(transaction: Transaction, studentId: string, now: Date, policy: ProductPolicy) {
  await lockPassengerRecords(transaction, [studentId]);
  const student = await transaction.user.findUnique({
    where: { id: studentId }, select: { creditScore: true, creditRecoveryCursor: true, role: true },
  });
  if (!student || student.role !== "STUDENT") return null;
  if (student.creditScore >= policy.initialCredit) return { creditScore: student.creditScore, nextRecoveryAt: null };
  let cursor = student.creditRecoveryCursor;
  if (!cursor) {
    const lastDeduction = await transaction.penalty.findFirst({
      where: { studentId, creditPointsDeducted: { gt: 0 } },
      orderBy: { createdAt: "desc" }, select: { createdAt: true },
    });
    cursor = lastDeduction?.createdAt ?? null;
  }
  if (!cursor) return { creditScore: student.creditScore, nextRecoveryAt: null };

  const interval = policy.creditRecoveryIntervalMs;
  const elapsed = Math.floor((now.getTime() - cursor.getTime()) / interval);
  if (elapsed <= 0) return {
    creditScore: student.creditScore, nextRecoveryAt: new Date(cursor.getTime() + interval),
  };

  const points = Math.min(policy.initialCredit - student.creditScore, elapsed * policy.creditRecoveryPoints);
  const creditScore = student.creditScore + points;
  const nextCursor = new Date(cursor.getTime() + elapsed * interval);
  await transaction.user.update({ where: { id: studentId }, data: { creditScore, creditRecoveryCursor: nextCursor } });
  await transaction.creditAdjustment.create({ data: {
    studentId, sourceKey: `recovery:${studentId}:${nextCursor.toISOString()}`, reason: "TIME_RECOVERY", points,
    balance: creditScore, occurredAt: now,
  } });
  await transaction.notification.create({ data: {
    userId: studentId, type: "CREDIT_RECOVERED", contextPath: "/student?view=account",
    message: `${points} passenger credit points recovered. Your balance is ${creditScore}.`,
  } });
  return { creditScore, nextRecoveryAt: creditScore < policy.initialCredit ? new Date(nextCursor.getTime() + interval) : null };
}
