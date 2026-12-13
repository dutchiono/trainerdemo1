import "server-only";
import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { appointmentConflictWhere } from "@/lib/calendar-week";

type Transaction = Prisma.TransactionClient;
type ConflictInput = Parameters<typeof appointmentConflictWhere>[0];

/** All schedule-assignment mutations for the same tenant share this transaction lock.
 * Read Committed gives the post-lock conflict query a snapshot of the previous
 * lock holder's committed state. The lock releases on commit or rollback.
 */
export async function calendarWrite<T>(organizationId: string, write: (tx: Transaction) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS acquired FROM pg_advisory_xact_lock(hashtextextended(${"trainer:calendar:v1:" + organizationId}::text, 0::bigint))`;
    return write(tx);
  }, { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 });
}

export async function hasAppointmentConflict(tx: Transaction, input: ConflictInput) {
  const where = appointmentConflictWhere(input);
  return Boolean(where && await tx.calendarEvent.findFirst({ where, select: { id: true } }));
}

export function appointmentConflictResponse() {
  return NextResponse.json({
    code: "SCHEDULE_CONFLICT",
    error: "The trainer or athlete already has something scheduled at this time.",
  }, { status: 409 });
}

export async function auditAppointmentOverride(tx: Transaction, organizationId: string, actorId: string, eventId: string) {
  await tx.auditEvent.create({
    data: { organizationId, actorId, action: "calendar.overlap.allowed", entityType: "CalendarEvent", entityId: eventId },
  });
}
