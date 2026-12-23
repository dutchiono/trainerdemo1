import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { includesPillar } from "@/lib/effective-assignments";
import { materializeRoutineSchedule } from "@/lib/routine-schedule";
import { clientAccessOrigin } from "@/lib/client-access";
import { validConsentOrigin } from "@/lib/consent-origin";
import { availableTestAthletes, isMarkedTestAthlete, mayManageTestAthletes } from "@/lib/test-athlete-access";

const schema = z
  .object({
    clientId: z.string().min(1),
    testAccountId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
    workoutProgramId: z.string().optional(),
    nutritionProgramId: z.string().optional(),
    habitProgramId: z.string().optional(),
    programId: z.string().optional(),
    startsOn: z.string().date(),
    trackKey: z.string().trim().min(1).max(80).default("STANDARD"),
    weekOffset: z.coerce.number().int().min(0).max(259).default(0),
  })
  .superRefine((value, ctx) => {
    if (
      !value.workoutProgramId &&
      !value.nutritionProgramId &&
      !value.habitProgramId &&
      !value.programId
    )
      ctx.addIssue({ code: "custom", message: "Select at least one template" });
  });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER","ADMIN","TRAINER"].includes(session.user.role))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Select a client, at least one template, and a start date",
      },
      { status: 400 },
    );
  const actor = session.user;
  const organizationId = actor.organizationId;
  const templateIds = [
    ...new Set(
      [
        parsed.data.workoutProgramId || parsed.data.programId,
        parsed.data.nutritionProgramId,
        parsed.data.habitProgramId,
      ].filter((item): item is string => Boolean(item)),
    ),
  ];
  // Snapshot the templates in the same serializable transaction that
  // creates the assignment. Concurrent template saves must see this plan
  // or this assignment must read the newly saved template (or retry).
  try {
    return await prisma.$transaction(async (tx) => {
      const [client, templates] = await Promise.all([
        tx.client.findFirst({
          where: { id: parsed.data.clientId, organizationId },
          select: { id: true,assignedTrainerId:true },
        }),
        tx.program.findMany({
          where: { id: { in: templateIds }, organizationId, status: "ACTIVE" },
          include: {
            routines: {
              include: { items: { orderBy: { sortOrder: "asc" } } },
              orderBy: [{ dayOffset: "asc" }, { createdAt: "asc" }, { id: "asc" }],
            },
            workoutRevisions: {
              where: { active: true },
              include: {
                templates: {
                  include: { exercises: { orderBy: { sortOrder: "asc" } } },
                  orderBy: { sortOrder: "asc" },
                },
              },
              orderBy: [{ startWeek: "asc" }, { importedAt: "desc" }],
            },
          },
        }),
      ]);
      if (!client || templates.length !== templateIds.length)
        return NextResponse.json(
          { error: "Client or template not found" },
          { status: 404 },
        );
      const marked=await isMarkedTestAthlete(client.id,tx);
      if(marked || parsed.data.testAccountId!==undefined){
        const origin=clientAccessOrigin();
        if(!marked || parsed.data.testAccountId!==client.id || !origin ||
          !validConsentOrigin(request.headers.get("origin"),request.headers.get("sec-fetch-site"),[origin]) ||
          !await mayManageTestAthletes(actor,tx) ||
          !(await availableTestAthletes(tx,organizationId,client.id)).length)
          return NextResponse.json({error:"This test assignment is not available."},{status:403});
      }
      if (actor.role==="TRAINER" && client.assignedTrainerId!==actor.id) return NextResponse.json({error:"Client or template not found"},{status:404});
      const selectedKinds = [
        [parsed.data.workoutProgramId || parsed.data.programId, "WORKOUT"],
        [parsed.data.nutritionProgramId, "NUTRITION"],
        [parsed.data.habitProgramId, "HABIT"],
      ] as const;
      const kindById = new Map(templates.map((template) => [template.id, template.kind]));
      if (selectedKinds.some(([id, kind]) => id && kindById.get(id) !== kind))
        return NextResponse.json(
          { error: "One or more templates were selected from the wrong editor" },
          { status: 400 },
        );
      const outsideDuration = templates.find(template => parsed.data.weekOffset >= Math.max(1, Math.min(260, template.durationWeeks || 1)));
      if (outsideDuration) return NextResponse.json({error:`Starting week ${parsed.data.weekOffset + 1} is outside ${outsideDuration.name} (${outsideDuration.durationWeeks || 1} weeks). Choose an earlier week for all selected templates.`},{status:400});
      const workoutProgramId =
        parsed.data.workoutProgramId || parsed.data.programId || null;
      const startsOn = new Date(`${parsed.data.startsOn}T12:00:00Z`);
      const sameDate = await tx.programAssignment.findMany({where:{clientId:client.id,status:"ACTIVE",startsOn:{gte:new Date(parsed.data.startsOn+"T00:00:00Z"),lte:new Date(parsed.data.startsOn+"T23:59:59Z")}},select:{workoutEnabled:true,nutritionProgramId:true,habitProgramId:true,templateSnapshot:true}});
      if (sameDate.some(row=>selectedKinds.some(([id,kind])=>id && includesPillar(row,kind)))) return NextResponse.json({error:"A program for one of these pillars already starts on that date. Choose a different effective date or manage the existing assignment."},{status:409});
      const primaryProgramId =
        workoutProgramId ||
        parsed.data.nutritionProgramId ||
        parsed.data.habitProgramId!;
      const templateById = new Map(
        templates.map((template) => [template.id, template]),
      );
      const snapshot = JSON.parse(
        JSON.stringify({
          version: 1,
          weekStartsSunday: true,
          workout: workoutProgramId ? templateById.get(workoutProgramId) : null,
          nutrition: parsed.data.nutritionProgramId
            ? templateById.get(parsed.data.nutritionProgramId)
            : null,
          habits: parsed.data.habitProgramId
            ? templateById.get(parsed.data.habitProgramId)
            : null,
        }),
      );
      const createdAssignment = await tx.programAssignment.create({
        data: {
          clientId: client.id,
          programId: primaryProgramId,
          workoutEnabled: Boolean(workoutProgramId),
          nutritionProgramId: parsed.data.nutritionProgramId || null,
          habitProgramId: parsed.data.habitProgramId || null,
          templateSnapshot: snapshot,
          assignedById: session.user.id,
          startsOn,
          trackKey: parsed.data.trackKey.toUpperCase().replace(/[^A-Z0-9_-]/g, "_"),
          weekOffset: parsed.data.weekOffset,
        },
      });
      const workoutSource = workoutProgramId ? templateById.get(workoutProgramId) : null;
      for (const revision of workoutSource?.workoutRevisions || []) {
        for (const template of revision.templates) {
          await tx.assignedWorkoutTemplate.create({ data: { programAssignmentId: createdAssignment.id, sourceTemplateId: template.id, phaseName: revision.phaseName, phaseOverview: revision.phaseOverview, phaseGoal: revision.phaseGoal, phaseStage: revision.phaseStage, startWeek: revision.startWeek, endWeek: revision.endWeek, trackKey: revision.trackKey, name: template.name, dayLabel: template.dayLabel, scheduledDays: template.scheduledDays, sessionFocus: template.sessionFocus, bodyFocus: template.bodyFocus, purpose: template.purpose, sortOrder: template.sortOrder, exercises: { create: template.exercises.map((exercise) => ({ sourceExerciseId: exercise.id, movement: exercise.movement, sets: exercise.sets, reps: exercise.reps, target: exercise.target, intensity: exercise.intensity, intensityDescription: exercise.intensityDescription, rest: exercise.rest, cues: exercise.cues, intent: exercise.intent, videoUrl: exercise.videoUrl, weekOverrides: exercise.weekOverrides ?? undefined, sortOrder: exercise.sortOrder })) } } });
        }
      }
      for (const [type, sourceId] of [["NUTRITION", parsed.data.nutritionProgramId], ["HABIT", parsed.data.habitProgramId]] as const) {
        const source = sourceId ? templateById.get(sourceId) : null;
        const rules = (source?.routines || []).map((routine) => ({
          ...routine, items: routine.items.filter((item) => item.type === type),
        }));
        // The recurrence horizon is the selected template’s own duration.
        const occurrences = materializeRoutineSchedule(rules, source?.durationWeeks || 1);
        // Store ordinary dated routine snapshots so rollback can read assignments
        // created by this release and later template edits never alter past work.
        const dated = occurrences.map(({ routine, dayOffset, items }, sortOrder) => ({
          id: randomUUID(), programAssignmentId: createdAssignment.id, sourceRoutineId: routine.id,
          type, name: routine.name, dayOffset, sortOrder, items,
        }));
        for (let offset = 0; offset < dated.length; offset += 500) {
          const batch = dated.slice(offset, offset + 500);
          await tx.assignedRoutine.createMany({ data: batch.map(({ id, programAssignmentId, sourceRoutineId, type, name, dayOffset, sortOrder }) => ({ id, programAssignmentId, sourceRoutineId, type, name, dayOffset, sortOrder })) });
          const items = batch.flatMap(({ id, items }) => items.map((item) => ({
            assignedRoutineId: id, sourceItemId: item.id, title: item.title, target: item.target,
            instructions: item.instructions, mediaUrl: item.mediaUrl, sortOrder: item.sortOrder,
          })));
          for (let itemOffset = 0; itemOffset < items.length; itemOffset += 500) {
            await tx.assignedRoutineItem.createMany({ data: items.slice(itemOffset, itemOffset + 500) });
          }
        }
      }
      await tx.programAssignmentEvent.create({
        data: {
          programAssignmentId: createdAssignment.id,
          actorId: session.user.id,
          type: "ASSIGNED",
          metadata: {
            startsOn: parsed.data.startsOn,
            workoutProgramId,
            nutritionProgramId: createdAssignment.nutritionProgramId,
            habitProgramId: createdAssignment.habitProgramId,
            trackKey: createdAssignment.trackKey,
            weekOffset: createdAssignment.weekOffset,
          },
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: session.user.id,
          action: "workout_program.assigned",
          entityType: "ProgramAssignment",
          entityId: createdAssignment.id,
        },
      });
      return NextResponse.json({ id: createdAssignment.id }, { status: 201 });
    }, { isolationLevel: "Serializable", timeout: 30000 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && ["P2034","P2002"].includes(String(error.code)))
      return NextResponse.json({ error: "An assignment or template changed while assigning. Check the effective date and try again." }, { status: 409 });
    throw error;
  }
}
