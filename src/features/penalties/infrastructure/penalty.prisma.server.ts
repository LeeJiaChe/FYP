import "server-only";

import { Prisma } from "@prisma/client";

import { promoteCompatibleWaitlistInTransaction } from "@/features/bookings/server";
import type { ProductPolicy } from "@/shared/config/policies";
import { lockTripPassengerRecords } from "@/shared/db/passenger-entitlement.server";
import { reconcileCredit } from "@/shared/db/student-credit.server";
import { prisma } from "@/shared/db/prisma.server";
import { deductNoShowCredit, restoreCredit } from "../domain/credit-policy";
import { isReservedNoShow } from "../domain/no-show-policy";
import {
  assertAppealPending,
  assertPenaltyCanBeAppealed,
  penaltyStatusForAppealDecision,
  PenaltyLifecycleError,
} from "../domain/penalty-lifecycle";

type Transaction = Prisma.TransactionClient;

export type PenaltyPersistenceFailure =
  | "PENALTY_NOT_FOUND"
  | "APPEAL_NOT_FOUND"
  | "FORBIDDEN"
  | "NOT_APPEALABLE"
  | "APPEAL_EXISTS"
  | "APPEAL_NOT_PENDING";

export class PenaltyPersistenceError extends Error {
  constructor(readonly code: PenaltyPersistenceFailure) {
    super(code);
    this.name = "PenaltyPersistenceError";
  }
}

async function lockTrip(transaction: Transaction, tripId: string): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new PenaltyPersistenceError("PENALTY_NOT_FOUND");
}

async function lockUserCredit(
  transaction: Transaction,
  userId: string,
): Promise<number> {
  const rows = await transaction.$queryRaw<Array<{ creditScore: number }>>`
    SELECT "creditScore" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE
  `;
  if (rows.length !== 1) throw new PenaltyPersistenceError("PENALTY_NOT_FOUND");
  return rows[0]!.creditScore;
}

export async function processNoShowsAtTripStopInTransaction(
  transaction: Transaction,
  tripId: string,
  tripStopId: string,
  now: Date,
  policy: ProductPolicy,
) {
  const stop = await transaction.tripStop.findFirst({
    where: { id: tripStopId, tripId },
    select: {
      id: true,
      stopName: true,
      actualDeparture: true,
      passedAt: true,
    },
  });
  if (!stop || (!stop.actualDeparture && !stop.passedAt)) {
    return { tripId, tripStopId, processed: [], promoted: [] };
  }

  const candidates = await transaction.booking.findMany({
    where: {
      tripId,
      boardingTripStopId: tripStopId,
      status: "CONFIRMED",
      checkedInAt: null,
    },
    // Concurrent no-shows on different Trips can lock the same student rows.
    orderBy: [{ studentId: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  await lockTripPassengerRecords(transaction, tripId);
  let waived = 0;
  const processed: Array<{
    bookingId: string;
    penaltyId: string;
    studentId: string;
    creditPointsDeducted: number;
    creditScore: number;
  }> = [];

  for (const candidate of candidates) {
    await transaction.$queryRaw`
      SELECT "id" FROM "Booking" WHERE "id" = ${candidate.id} FOR UPDATE
    `;
    const booking = await transaction.booking.findUnique({
      where: { id: candidate.id },
      include: { boardingTripStop: true, promotedFromWaitlist: { select: { promotedAt: true } } },
    });
    if (
      !booking ||
      !isReservedNoShow({
        bookingStatus: booking.status,
        checkedInAt: booking.checkedInAt,
        boardingActualDeparture: booking.boardingTripStop.actualDeparture,
        boardingPassedAt: booking.boardingTripStop.passedAt,
      })
    ) {
      continue;
    }

    const existingPenalty = await transaction.penalty.findUnique({
      where: { bookingId: booking.id },
    });
    const promotedAt = booking.promotedFromWaitlist?.promotedAt;
    const departedAt = stop.actualDeparture ?? stop.passedAt;
    const promotionLead = promotedAt && departedAt ? departedAt.getTime() - promotedAt.getTime() : null;
    const latePromotion = promotionLead !== null && promotionLead >= 0 && promotionLead < policy.latePromotionExemptionMs;
    await transaction.booking.update({
      where: { id: booking.id },
      data: { status: "NO_SHOW", outcomeReason: latePromotion ? "LATE_PROMOTION_EXEMPT" : null },
    });
    await transaction.reservedSeatSegment.deleteMany({
      where: { bookingId: booking.id },
    });
    if (existingPenalty) continue;
    if (latePromotion) {
      waived += 1;
      await transaction.notification.create({ data: {
        userId: booking.studentId, type: "NO_SHOW", contextPath: "/student?view=journeys",
        message: "Your waitlist promotion was less than 15 minutes before actual departure. No credit was deducted.",
        deduplicationKey: `late-promotion:${booking.id}`,
      } });
      continue;
    }

    const credit = await reconcileCredit(transaction, booking.studentId, now, policy);
    const currentCredit = credit?.creditScore ?? await lockUserCredit(transaction, booking.studentId);
    const deduction = deductNoShowCredit(currentCredit, policy);
    const penalty = await transaction.penalty.create({
      data: {
        bookingId: booking.id,
        studentId: booking.studentId,
        type: "RESERVED_NO_SHOW",
        creditPointsDeducted: deduction.pointsChanged,
        reason: `Reserved journey no-show at ${stop.stopName}`,
        status: "ACTIVE",
        createdAt: now,
      },
    });
    await transaction.user.update({
      where: { id: booking.studentId },
      data: { creditScore: deduction.score, ...(deduction.pointsChanged > 0 ? { creditRecoveryCursor: now } : {}) },
    });
    await transaction.creditAdjustment.create({ data: {
      studentId: booking.studentId, sourceKey: `penalty:${penalty.id}`, reason: "RESERVED_NO_SHOW",
      points: -deduction.pointsChanged, balance: deduction.score, occurredAt: now,
    } });
    await transaction.notification.create({
      data: {
        userId: booking.studentId,
        type: "PENALTY_ISSUED",
        deduplicationKey: `penalty-issued:${penalty.id}`,
        message: `A reserved no-show penalty deducted ${deduction.pointsChanged} credit points for ${stop.stopName}.`,
        contextPath: "/student?view=journeys",
      },
    });
    processed.push({
      bookingId: booking.id,
      penaltyId: penalty.id,
      studentId: booking.studentId,
      creditPointsDeducted: deduction.pointsChanged,
      creditScore: deduction.score,
    });
  }

  const promoted =
    processed.length + waived > 0
      ? await promoteCompatibleWaitlistInTransaction(
          transaction,
          tripId,
          now,
          policy,
        )
      : [];
  return { tripId, tripStopId, processed, promoted };
}

export async function processNoShowsAtTripStopRecord(
  tripId: string,
  tripStopId: string,
  now: Date,
  policy: ProductPolicy,
) {
  return prisma.$transaction(async (transaction) => {
    await lockTrip(transaction, tripId);
    return processNoShowsAtTripStopInTransaction(
      transaction,
      tripId,
      tripStopId,
      now,
      policy,
    );
  });
}

export async function reconcileNoShowRecords(now: Date, policy: ProductPolicy) {
  const candidates = await prisma.tripStop.findMany({
    where: {
      OR: [{ actualDeparture: { not: null } }, { passedAt: { not: null } }],
      boardingBookings: {
        some: { status: "CONFIRMED", checkedInAt: null },
      },
    },
    select: { id: true, tripId: true },
    orderBy: { plannedDeparture: "asc" },
    take: 100,
  });
  const results = [];
  for (const candidate of candidates) {
    results.push(
      await processNoShowsAtTripStopRecord(
        candidate.tripId,
        candidate.id,
        now,
        policy,
      ),
    );
  }
  return results;
}

export async function reconcileStudentCreditRecords(now: Date, policy: ProductPolicy) {
  const threshold = new Date(now.getTime() - policy.creditRecoveryIntervalMs);
  const candidates = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT u."id" FROM "User" u
    WHERE u."role" = 'STUDENT' AND u."creditScore" < ${policy.initialCredit}
      AND COALESCE(u."creditRecoveryCursor", (
        SELECT max(p."createdAt") FROM "Penalty" p WHERE p."studentId" = u."id" AND p."creditPointsDeducted" > 0
      )) <= ${threshold}
    ORDER BY u."creditRecoveryCursor" NULLS FIRST, u."id" LIMIT 100
  `;
  for (const { id } of candidates) await prisma.$transaction((transaction) => reconcileCredit(transaction, id, now, policy));
  return candidates.map(({ id }) => id);
}

export async function listStudentPenaltyRecords(studentId: string, now: Date, policy: ProductPolicy) {
  const credit = await prisma.$transaction((transaction) => reconcileCredit(transaction, studentId, now, policy));
  const ledger = await prisma.creditAdjustment.findMany({
    where: { studentId }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 100,
    select: { id: true, reason: true, points: true, balance: true, occurredAt: true },
  });
  const [student, penalties] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: { creditScore: true },
    }),
    prisma.penalty.findMany({
      where: { studentId },
      include: {
        booking: {
          include: {
            tripSeat: { select: { seatNumber: true } },
            boardingTripStop: { select: { stopName: true, plannedDeparture: true } },
            dropOffTripStop: { select: { stopName: true } },
            trip: {
              include: {
                route: { select: { name: true } },
                bus: { select: { plateNumber: true } },
              },
            },
          },
        },
        appeal: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  if (!student) throw new PenaltyPersistenceError("FORBIDDEN");
  return { student, penalties, ledger, nextRecoveryAt: credit?.nextRecoveryAt ?? null };
}

export async function submitAppealRecord(
  studentId: string,
  penaltyId: string,
  reason: string,
  now: Date,
  policy: ProductPolicy,
) {
  try {
    return await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT "id" FROM "Penalty" WHERE "id" = ${penaltyId} FOR UPDATE
      `;
      const penalty = await transaction.penalty.findUnique({
        where: { id: penaltyId },
        include: { appeal: true },
      });
      if (!penalty) throw new PenaltyPersistenceError("PENALTY_NOT_FOUND");
      if (penalty.studentId !== studentId) {
        throw new PenaltyPersistenceError("FORBIDDEN");
      }
      if (now.getTime() - penalty.createdAt.getTime() > policy.appealWindowMs) throw new PenaltyPersistenceError("NOT_APPEALABLE");
      if (penalty.appeal) throw new PenaltyPersistenceError("APPEAL_EXISTS");
      try {
        assertPenaltyCanBeAppealed(penalty.status);
      } catch (error) {
        if (error instanceof PenaltyLifecycleError) {
          throw new PenaltyPersistenceError("NOT_APPEALABLE");
        }
        throw error;
      }
      const appeal = await transaction.penaltyAppeal.create({
        data: { penaltyId, studentId, reason, status: "PENDING", createdAt: now },
      });
      await transaction.penalty.update({
        where: { id: penaltyId },
        data: { status: "APPEALED" },
      });
      return appeal;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new PenaltyPersistenceError("APPEAL_EXISTS");
    }
    throw error;
  }
}

export async function listAdminAppealRecords() {
  return prisma.penaltyAppeal.findMany({
    include: {
      student: { select: { name: true, studentId: true } },
      penalty: {
        include: {
          booking: {
            include: {
              tripSeat: { select: { seatNumber: true } },
              boardingTripStop: { select: { stopName: true, plannedDeparture: true } },
              dropOffTripStop: { select: { stopName: true } },
              trip: { include: { route: { select: { name: true } } } },
            },
          },
        },
      },
      reviewedByAdmin: { select: { name: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });
}

export async function correctNoShowPenaltyRecord(adminId: string, penaltyId: string, reason: string, now: Date, policy: ProductPolicy) {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "id" FROM "Penalty" WHERE "id" = ${penaltyId} FOR UPDATE`;
    const penalty = await transaction.penalty.findUnique({ where: { id: penaltyId }, include: { appeal: true, booking: { select: { tripId: true } } } });
    if (!penalty) throw new PenaltyPersistenceError("PENALTY_NOT_FOUND");
    if (penalty.status === "OVERTURNED") throw new PenaltyPersistenceError("NOT_APPEALABLE");
    const admin = await transaction.user.findUnique({ where: { id: adminId }, select: { role: true } });
    if (admin?.role !== "ADMIN") throw new PenaltyPersistenceError("FORBIDDEN");
    const credit = await reconcileCredit(transaction, penalty.studentId, now, policy);
    const before = credit?.creditScore ?? await lockUserCredit(transaction, penalty.studentId);
    const creditScore = restoreCredit(before, penalty.creditPointsDeducted, policy).score;
    await transaction.user.update({ where: { id: penalty.studentId }, data: { creditScore } });
    await transaction.penalty.update({ where: { id: penalty.id }, data: { status: "OVERTURNED" } });
    await transaction.booking.update({ where: { id: penalty.bookingId }, data: { outcomeReason: "OPERATOR_ERROR_CORRECTED" } });
    await transaction.creditAdjustment.create({ data: {
      studentId: penalty.studentId, sourceKey: `restore:${penalty.id}`, reason: `Operator correction: ${reason}`,
      actorId: adminId, balance: creditScore, points: creditScore - before, occurredAt: now,
    } });
    if (penalty.appeal?.status === "PENDING") await transaction.penaltyAppeal.update({
      where: { id: penalty.appeal.id }, data: { status: "APPROVED", reviewedByAdminId: adminId, adminComment: reason, resolvedAt: now },
    });
    await transaction.notification.create({ data: {
      userId: penalty.studentId, type: "APPEAL_RESOLVED", contextPath: "/student?view=account",
      message: `Admin corrected your penalty and restored ${creditScore - before} points. ${reason}`,
      deduplicationKey: `penalty-corrected:${penalty.id}`,
    } });
    return { creditScore, penaltyId, tripId: penalty.booking.tripId, studentId: penalty.studentId };
  });
}

export async function resolveAppealRecord(
  adminId: string,
  appealId: string,
  decision: "APPROVED" | "REJECTED",
  adminComment: string,
  now: Date,
  policy: ProductPolicy,
) {
  return prisma.$transaction(async (transaction) => {
    const reference = await transaction.penaltyAppeal.findUnique({ where: { id: appealId }, select: { penaltyId: true } });
    if (!reference) throw new PenaltyPersistenceError("APPEAL_NOT_FOUND");
    await transaction.$queryRaw`SELECT "id" FROM "Penalty" WHERE "id" = ${reference.penaltyId} FOR UPDATE`;
    await transaction.$queryRaw`
      SELECT "id" FROM "PenaltyAppeal" WHERE "id" = ${appealId} FOR UPDATE
    `;
    const appeal = await transaction.penaltyAppeal.findUnique({
      where: { id: appealId },
      include: { penalty: true },
    });
    if (!appeal) throw new PenaltyPersistenceError("APPEAL_NOT_FOUND");
    if (appeal.status !== "PENDING" || appeal.penalty.status === "OVERTURNED") {
      throw new PenaltyPersistenceError("APPEAL_NOT_PENDING");
    }
    try {
      assertAppealPending(appeal.status);
    } catch {
      throw new PenaltyPersistenceError("APPEAL_NOT_PENDING");
    }

    const credit = await reconcileCredit(transaction, appeal.studentId, now, policy);
    const currentCredit = credit?.creditScore ?? await lockUserCredit(transaction, appeal.studentId);
    const penaltyStatus = penaltyStatusForAppealDecision(decision);
    let creditScore = currentCredit;
    if (decision === "APPROVED") {
      creditScore = restoreCredit(
        currentCredit,
        appeal.penalty.creditPointsDeducted,
        policy,
      ).score;
      await transaction.user.update({
        where: { id: appeal.studentId },
        data: { creditScore },
      });
      await transaction.creditAdjustment.create({ data: {
        studentId: appeal.studentId, sourceKey: `restore:${appeal.penaltyId}`, reason: "APPEAL_APPROVED",
        points: creditScore - currentCredit, balance: creditScore, actorId: adminId, occurredAt: now,
      } });
    }
    await transaction.penaltyAppeal.update({
      where: { id: appeal.id },
      data: {
        status: decision,
        reviewedByAdminId: adminId,
        adminComment: adminComment || null,
        resolvedAt: now,
      },
    });
    await transaction.penalty.update({
      where: { id: appeal.penaltyId },
      data: { status: penaltyStatus },
    });
    await transaction.notification.create({
      data: {
        userId: appeal.studentId,
        type: "APPEAL_RESOLVED",
        deduplicationKey: `appeal-resolved:${appeal.id}`,
        message:
          decision === "APPROVED"
            ? `Your penalty appeal was approved. ${creditScore - currentCredit} credit points were restored.${adminComment ? ` Staff note: ${adminComment}` : ""}`
            : `Your penalty appeal was rejected and the deduction remains.${adminComment ? ` Staff note: ${adminComment}` : ""}`,
        contextPath: "/student?view=journeys",
      },
    });
    return {
      outcome: "RESOLVED" as const,
      appealId,
      status: decision,
      penaltyStatus,
      creditScore,
    };
  });
}
