import "server-only";

import type { Prisma } from "@prisma/client";

export async function lockScheduleKey(transaction: Prisma.TransactionClient, key: string) {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
