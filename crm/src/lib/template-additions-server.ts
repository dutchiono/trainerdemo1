import { TemplateAdditionError } from "@/lib/template-change-error";
export { TemplateAdditionError } from "@/lib/template-change-error";
import type { Prisma } from "@/generated/prisma/client";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { addDays, zonedDateKey } from "@/lib/client-experience";
import { assignmentWeekStart } from "@/lib/calendar-day-key";
import { effectiveAssignmentSelect, effectivePillarThrough } from "@/lib/effective-assignments";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { prisma } from "@/lib/prisma";
import { routineRepeat } from "@/lib/routine-schedule";
import { planTemplateAdditions, summarizeTemplateAdditions, type AdditionKind } from "@/lib/template-additions";

export type TemplateAdditionInput = { assignmentId: string; actorId: string; organizationId: string; fromDate?: string; previewToken?: string; originSecret: string };
const eventType = "TEMPLATE_ADDITIONS";
const maxTokenAge = 15 * 60_000;



const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const key = (value: Date) => value.toISOString().slice(0, 10);
const limit = (n: number | null | undefined) => Number.isInteger(n) && Number(n) >= 1 ? Math.min(260, Number(n)) : 0;
const maxDate = (left: string, right: string) => left > right ? left : right;

function token(input: TemplateAdditionInput, fromDate: string, issued: number, fingerprint: string) {
  const payload = JSON.stringify(["trainer-template-additions-v1", input.organizationId, input.actorId, input.assignmentId, fromDate, issued, fingerprint]);
  return `${issued}.${createHmac("sha256", input.originSecret).update(payload).digest("hex")}`;
}

function equalToken(left: string, right: string) {
  return left.length === right.length && timingSafeEqual(Buffer.from(left), Buffer.from(right));
}

type CandidateTemplate = { id: string; kind: AdditionKind; durationWeeks: number | null; routines: Parameters<typeof planTemplateAdditions>[0]["templates"][number]["rules"] };
type ReviewOptions = { candidate: CandidateTemplate; newItemId: string; applyReviewed?: boolean };

export async function syncTemplateAdditions(input: TemplateAdditionInput) {
  return prisma.$transaction((tx) => syncTemplateAdditionsInTransaction(tx, input), { isolationLevel: "Serializable", timeout: 15000 });
}

export async function syncTemplateAdditionsInTransaction(tx: Prisma.TransactionClient, input: TemplateAdditionInput, review?: ReviewOptions) {
    const assignment = await tx.programAssignment.findFirst({
      where: { id: input.assignmentId, client: { organizationId: input.organizationId }, program: { organizationId: input.organizationId } },
      select: {
        id: true, clientId: true, programId: true, status: true, weekOffset: true,
        startsOn: true, endsOn: true, workoutEnabled: true, templateSnapshot: true,
        nutritionProgramId: true, habitProgramId: true,
        program: { select: { organization: { select: { timezone: true } } } },
        coachingDayMoves: { select: { weekNumber: true, sourceDayNumber: true, scheduledFor: true, mode: true } },
        overrides: { where: { category: { in: ["HABIT", "NUTRITION"] }, field: "title" }, select: { targetId: true, value: true } },
        assignedRoutines: { include: { items: true }, orderBy: { id: "asc" } },
        events: { where: { type: { in: [eventType, "STRUCTURE_UPDATE", "STRUCTURE_REMOVE"] } }, select: { type: true, actorId: true, metadata: true } },
      },
    });
    if (!assignment) throw new TemplateAdditionError("Client program not found", 404);
    if (assignment.status !== "ACTIVE") throw new TemplateAdditionError("Only active client programs can receive additions", 409);
    const now = Date.now();
    const tomorrow = addDays(zonedDateKey(new Date(now), assignment.program.organization.timezone), 1);
    const startsOn = key(assignment.startsOn);
    const earliestDate = maxDate(tomorrow, startsOn);
    const fromDate = input.fromDate ?? earliestDate;
    const requestId = input.previewToken ? digest(input.previewToken) : null;
    if (requestId) {
      const completed = assignment.events.find((event) => event.type === eventType && event.actorId === input.actorId &&
        object(event.metadata).requestId === requestId && object(event.metadata).fromDate === fromDate);
      if (completed) return { applied: Number(object(completed.metadata).applied), fromDate };
    }
    if (review && fromDate < earliestDate) return { previewToken: "", fromDate, earliestDate, additions: [], skips: [{ reason: "outsideProgram", count: 1 }] };
    if (fromDate < earliestDate) throw new TemplateAdditionError(`Choose ${earliestDate} or later. Today and past days are protected.`, 400);

    const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
    // Keep stored day offsets in the source program, not relative to the enrollment date.
    const monday = assignmentWeekStart(addDays(startsOn, -assignment.weekOffset * 7), snapshot?.weekStartsSunday);
    const siblings=await tx.programAssignment.findMany({
      where:{clientId:assignment.clientId,client:{organizationId:input.organizationId}},
      select:effectiveAssignmentSelect,
    });
    const sources = [
      { type: "HABIT" as const, id: assignment.habitProgramId, frozen: snapshot?.habits },
      { type: "NUTRITION" as const, id: assignment.nutritionProgramId, frozen: snapshot?.nutrition },
    ].map(source=>({...source,endsOn:effectivePillarThrough(siblings,assignment.id,source.type,fromDate)}));
    const endsOn = sources.reduce((end, source)=>source.endsOn && source.endsOn>end ? source.endsOn : end,addDays(fromDate,-1));
    const oldRules = sources.flatMap((source) => Array.isArray(source.frozen?.routines) ? source.frozen.routines : []);
    const fallbackWouldChange = !assignment.assignedRoutines.some((row) => row.active) &&
      oldRules.some((row) => !routineRepeat(row.notes) && row.items?.length);
    const legacy = !snapshot || !Number.isInteger(assignment.weekOffset) || assignment.weekOffset < 0 || fallbackWouldChange || sources.some((source) =>
      source.id && (!source.frozen || source.frozen.id !== source.id || !Array.isArray(source.frozen.routines) || !limit(source.frozen.durationWeeks)));
    if (legacy) {
      if (input.previewToken) throw new TemplateAdditionError("This older program cannot safely receive automatic additions", 409);
      return { previewToken: "", fromDate, earliestDate, additions: [], skips: [{ reason: "legacyAssignment", count: 1 }] };
    }
    if (fromDate > endsOn) {
      if (input.previewToken) throw new TemplateAdditionError("The start date is beyond this program’s end", 409);
      return { previewToken: "", fromDate, earliestDate, additions: [], skips: [{ reason: "outsideProgram", count: 1 }] };
    }

    const programIds = sources.flatMap((source) => source.id ? [source.id] : []);
    const [programs, logs] = await Promise.all([
      tx.program.findMany({
        where: { id: { in: programIds }, organizationId: input.organizationId, status: "ACTIVE" },
        select: { id: true, kind: true, durationWeeks: true, routines: {
          orderBy: [{ dayOffset: "asc" }, { createdAt: "asc" }, { id: "asc" }],
          include: { items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
        } },
      }),
      tx.dailyCoachingLog.findMany({ where: { clientId: assignment.clientId, dayKey: { gte: fromDate, lte: endsOn } }, select: { dayKey: true }, distinct: ["dayKey"] }),
    ]);
    const knownItemIds = new Set(oldRules.flatMap((row) => (row.items ?? []).map((item) => item.id)));
    const occupied: { type: AdditionKind; dayOffset: number; title: string }[] = [];
    const sourceDayVetoes = new Set<string>();
    const oldOffsets = new Map<string, Set<number>>();
    const oldTitles = new Map<string, Set<string>>();
    const includeOffset = (id: string, value: number) => {
      const values = oldOffsets.get(id) ?? new Set<number>(); values.add(value); oldOffsets.set(id, values);
    };
    const includeTitle = (id: string, value: string) => {
      const values = oldTitles.get(id) ?? new Set<string>(); values.add(value); oldTitles.set(id, values);
    };
    for (const event of assignment.events) {
      const metadata = object(event.metadata);
      if (event.type === eventType) {
        if (Array.isArray(metadata.sourceItemIds)) for (const id of metadata.sourceItemIds) if (typeof id === "string") knownItemIds.add(id);
      } else if (typeof metadata.entityId === "string") {
        const before = object(metadata.before);
        if (metadata.entity === "ROUTINE" && typeof before.dayOffset === "number") includeOffset(metadata.entityId, before.dayOffset);
        if (metadata.entity === "ITEM" && typeof before.title === "string") includeTitle(metadata.entityId, before.title);
      }
    }
    for (const override of assignment.overrides) if (override.targetId && typeof override.value === "string") includeTitle(override.targetId, override.value);
    for (const routine of assignment.assignedRoutines) {
      if (routine.type !== "HABIT" && routine.type !== "NUTRITION") continue;
      if (routine.sourceRoutineId) {
        const displaced = [...(oldOffsets.get(routine.id) ?? [])].filter((offset) => offset !== routine.dayOffset);
        for (const offset of [...displaced, ...(!routine.active ? [routine.dayOffset] : [])]) {
          sourceDayVetoes.add(JSON.stringify([routine.type, routine.sourceRoutineId, offset]));
        }
      }
      for (const item of routine.items) {
        if (item.sourceItemId) knownItemIds.add(item.sourceItemId);
        for (const dayOffset of new Set([routine.dayOffset, ...(oldOffsets.get(routine.id) ?? [])])) {
          // Persisted inactive rows and old manual names are intentional vetoes.
          for (const title of new Set([item.title, ...(oldTitles.get(item.id) ?? [])])) occupied.push({ type: routine.type, dayOffset, title });
        }
      }
    }
    const wholeDayMoves = new Map(assignment.coachingDayMoves.filter((move) => move.mode === "WHOLE_DAY")
      .map((move) => [(move.weekNumber - 1) * 7 + move.sourceDayNumber - 1, key(move.scheduledFor)]));
    const plan = planTemplateAdditions({
      templates: sources.flatMap((source) => {
        if (review && (review.candidate.id !== source.id || review.candidate.kind !== source.type)) return [];
        const program = review?.candidate ?? programs.find((candidate) => candidate.id === source.id && candidate.kind === source.type);
        const durationWeeks = Math.min(limit(source.frozen?.durationWeeks), limit(program?.durationWeeks));
        return program && durationWeeks && source.endsOn ? [{ type: source.type, rules: program.routines, durationWeeks, endsOn: source.endsOn }] : [];
      }),
      onlyItemId: review?.newItemId, fromDate, monday, weekStartsSunday: snapshot?.weekStartsSunday, startsOn, endsOn, knownItemIds, occupied, protectedDates: new Set(logs.map((log) => log.dayKey)), wholeDayMoves, sourceDayVetoes,
    });
    const fingerprint = digest(JSON.stringify(plan));
    if (!input.previewToken && !review?.applyReviewed) return { previewToken: token(input, fromDate, now, fingerprint), fromDate, earliestDate, additions: summarizeTemplateAdditions(plan.additions), skips: plan.skips, ...(review ? { planFingerprint: fingerprint } : {}) };
    const issued = Number(input.previewToken?.split(".")[0]);
    if (!review?.applyReviewed && (!input.previewToken || !Number.isSafeInteger(issued) || issued > now || now - issued > maxTokenAge || !equalToken(input.previewToken, token(input, fromDate, issued, fingerprint)))) {
      throw new TemplateAdditionError("The preview expired or the program changed. Preview the additions again.", 409);
    }
    if (!plan.additions.length) throw new TemplateAdditionError("There are no new additions to apply", 409);
    const nextOrder = assignment.assignedRoutines.reduce((highest, row) => Math.max(highest, row.sortOrder), -1) + 1;
    const groups = new Map<string, typeof plan.additions>();
    for (const addition of plan.additions) {
      const id = JSON.stringify([addition.type, addition.sourceRoutineId, addition.dayOffset]);
      const items = groups.get(id) ?? []; items.push(addition); groups.set(id, items);
    }
    const rows = [...groups.values()].map((items, i) => {
      const { type, sourceRoutineId, routineName, dayOffset } = items[0];
      return { id: randomUUID(), programAssignmentId: assignment.id, type, sourceRoutineId, name: routineName, dayOffset, sortOrder: nextOrder + i, items };
    });
    for (let i = 0; i < rows.length; i += 500) {
      const page = rows.slice(i, i + 500);
      await tx.assignedRoutine.createMany({ data: page.map(({ id, programAssignmentId, type, sourceRoutineId, name, dayOffset, sortOrder }) => ({ id, programAssignmentId, type, sourceRoutineId, name, dayOffset, sortOrder })) });
      const items = page.flatMap(({ id, items }) => items.map((item) => ({ assignedRoutineId: id, sourceItemId: item.id, title: item.title, target: item.target, instructions: item.instructions, mediaUrl: item.mediaUrl, sortOrder: item.sortOrder })));
      for (let j = 0; j < items.length; j += 500) await tx.assignedRoutineItem.createMany({ data: items.slice(j, j + 500) });
    }
    const applied = plan.additions.length;
    await tx.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, actorId: input.actorId, type: eventType,
      metadata: { fromDate, applied, requestId, sourceItemIds: [...new Set(plan.additions.map((item) => item.id))] },
    } });
    return { applied, fromDate };
}
