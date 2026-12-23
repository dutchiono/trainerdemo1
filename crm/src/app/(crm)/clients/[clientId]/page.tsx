import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { getCoachNutritionSummary } from "@/lib/client-experience";
import { NutritionTargetSummary } from "@/components/NutritionTargetSummary";
import { NutritionPlanEditor } from "@/components/NutritionPlanEditor";
import { publicSignupVerifiedAction } from "@/lib/public-athlete-signup";
import { PilotLeadActivationButton } from "@/components/PilotLeadActivationButton";
import { mayActivatePilotLead, pilotInviteAcceptedAction, requiresAthleteInvite } from "@/lib/athlete-pilot";
import { ClientReminderStatus } from "@/components/ReminderInsights";
import { canViewReminderInsights } from "@/lib/reminder-insights";
import { DeleteClientButton } from "@/components/DeleteClientButton";
import { CoachAssignmentEditor } from "@/components/CoachAssignmentEditor";
import { canManageCoachAssignment, coachAssignmentRoles } from "@/lib/coach-assignment";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { ClientProgramForm } from "@/components/WorkoutAssignmentForm";
import { ClientProgramStatusButton } from "@/components/ClientProgramStatusButton";
import { zonedDateKey, addDays, isoDayOfWeek } from "@/lib/client-experience";
import { availableTestAthletes, isMarkedTestAthlete, mayManageTestAthletes } from "@/lib/test-athlete-access";
import { assignmentDay, assignmentPillars, effectivePillar, includesPillar, pillarEnd, assignmentDisplayState } from "@/lib/effective-assignments";

function date(value: Date | null | undefined) {
  return value
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeZone: "America/New_York",
      }).format(value)
    : "—";
}

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ reminders?: string | string[] }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const { clientId } = await params;
  const includeReminderDue = (await searchParams).reminders === "due";
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: session.user.organizationId },
    include: {
      assignedTrainer: { select: { name: true, organizationId: true } },
      organization: { select: { timezone: true } },
      programAssignments: {
        include: {
          program: { select: { id: true, name: true, durationWeeks: true } },
          nutritionProgram: { select: { id: true, name: true, durationWeeks: true } },
          habitProgram: { select: { id: true, name: true, durationWeeks: true } },
          _count: { select: { workoutSessions: true } },
        },
        orderBy: { startsOn: "desc" },
      },
      athleteGoals: {
        where: { status: "ACTIVE" },
        orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }],
      },
      calendarEvents: {
        where: { startsAt: { gte: new Date() }, status: "SCHEDULED" },
        orderBy: { startsAt: "asc" },
        take: 5,
      },
      checkIns: {
        orderBy: { submittedAt: "desc" },
        take: 5,
        select: {
          id: true,
          submittedAt: true,
          reviewedAt: true,
          painLevel: true,
          weekReflection: true,
          averageWeight: true,
        },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          number: true,
          status: true,
          totalCents: true,
          amountPaidCents: true,
          dueAt: true,
        },
      },
      onboardingAgreement: { select: { acknowledgedAt: true } },
      nutritionPlan: true,
      nutritionHistory: { orderBy: { createdAt: "desc" }, take: 24 },
      _count: { select: { invoices: true, subscriptions: true } },
    },
  });
  if (!client) notFound();
  const canAssignCoach = canManageCoachAssignment(session.user.role);
  const marker = await isMarkedTestAthlete(client.id);
  const today = zonedDateKey(new Date(),client.organization.timezone);
  const weekSunday = addDays(today, -(isoDayOfWeek(today) % 7));
  const canAssignPrograms = ["OWNER","ADMIN","TRAINER"].includes(session.user.role) && (!marker || (await mayManageTestAthletes(session.user) && (await availableTestAthletes(prisma,session.user.organizationId,client.id)).length > 0)) && (session.user.role !== "TRAINER" || client.assignedTrainerId === session.user.id);
  const templates = canAssignPrograms ? await prisma.program.findMany({ where: {organizationId:session.user.organizationId,status:"ACTIVE"}, select: {id:true,name:true,kind:true,durationWeeks:true,workoutRevisions:{where:{active:true},select:{templates:{select:{id:true},take:1}}}},orderBy:{name:"asc"} }) : [];
  const assignedCoachName = client.assignedTrainer?.organizationId === session.user.organizationId ? client.assignedTrainer.name : null;
  const availableCoaches = canAssignCoach ? await prisma.user.findMany({
    where: { organizationId: session.user.organizationId, isActive: true, role: { in: [...coachAssignmentRoles] } },
    select: { id: true, name: true, role: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  }) : [];
  const effectiveNutrition = await getCoachNutritionSummary({
    organizationId: session.user.organizationId,
    clientId: client.id,
    timezone: client.organization.timezone,
    personal: client.nutritionPlan,
  });
  const canActivatePilot = mayActivatePilotLead(session.user.role)
    && client.status === "LEAD" && client.userId
    && Boolean(await prisma.auditEvent.findFirst({
      where: { organizationId: session.user.organizationId, actorId: client.userId, action: { in: requiresAthleteInvite() ? [pilotInviteAcceptedAction] : [pilotInviteAcceptedAction, publicSignupVerifiedAction] }, entityType: "Client", entityId: client.id },
      select: { id: true },
    }));
  const recentLogs = await prisma.dailyCoachingLog.findMany({
    where: { clientId: client.id },
    orderBy: { id: "desc" },
    take: 300,
  });
  const logsByDay = new Map<string, Map<string, (typeof recentLogs)[number]>>();
  for (const row of recentLogs) {
    const day = logsByDay.get(row.dayKey) ?? new Map<string, (typeof recentLogs)[number]>();
    if (!day.has(row.itemKey)) day.set(row.itemKey, row);
    logsByDay.set(row.dayKey, day);
  }
  const logDays = [...logsByDay].sort(([a], [b]) => b.localeCompare(a));
  const fullName = `${client.firstName} ${client.lastName}`;
  const nutrition = client.nutritionPlan;
  const schedule = Array.isArray(nutrition?.schedule)
    ? nutrition.schedule.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const nutritionInitial = {
    weightLb: Number(
      nutrition?.weightLb ||
        client.checkIns.find((item) => item.averageWeight)?.averageWeight ||
        180,
    ),
    heightIn: Number(nutrition?.heightIn || 70),
    age: nutrition?.age || 35,
    sex: (nutrition?.sex === "FEMALE" ? "FEMALE" : "MALE") as "MALE" | "FEMALE",
    activityLevel: (["SEDENTARY", "LIGHT", "MODERATE", "HIGH"].includes(
      nutrition?.activityLevel || "",
    )
      ? nutrition?.activityLevel
      : "MODERATE") as "SEDENTARY" | "LIGHT" | "MODERATE" | "HIGH",
    goal: (["FAT_LOSS", "RECOMP", "MAINTENANCE", "STRENGTH_GAIN"].includes(
      nutrition?.goal || "",
    )
      ? nutrition?.goal
      : "RECOMP") as "FAT_LOSS" | "RECOMP" | "MAINTENANCE" | "STRENGTH_GAIN",
    trainingDaysPerWeek: nutrition?.trainingDaysPerWeek || 4,
    caloriesTarget: nutrition?.caloriesTarget ?? null,
    proteinGrams: nutrition?.proteinGrams ?? null,
    carbsGrams: nutrition?.carbsGrams ?? null,
    fatGrams: nutrition?.fatGrams ?? null,
    waterOunces: nutrition?.waterOunces ?? null,
    coachOverride: nutrition?.coachOverride || false,
    scheduleText: schedule.join("\n"),
    notes: nutrition?.notes || "",
  };
  return (
    <>
      <div className="mb-5">
        <Link
          href="/clients"
          className="text-sm font-bold text-field-forest underline"
        >
          All clients
        </Link>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          eyebrow="CLIENT"
          title={fullName}
          description={`${client.status.toLowerCase()} · ${assignedCoachName || (client.assignedTrainerId ? "Assigned coach unavailable" : "No trainer assigned")}`}
        />
        <div className="flex flex-wrap gap-2">
          <form action="/api/view-mode/client">
            <input type="hidden" name="clientId" value={client.id} />
            <button className="rounded-lg border border-field-stone bg-white px-4 py-2 font-bold">
              Open client view
            </button>
          </form>
          <Link href="#client-management" className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Manage programs</Link>
        </div>
      </div>
      <div id="client-management" className="scroll-mt-20">
      {canAssignCoach && <CoachAssignmentEditor
        key={client.id}
        clientId={client.id}
        assignedCoachId={client.assignedTrainerId}
        assignedCoachName={assignedCoachName}
        coaches={availableCoaches}
      />}
      <section id="client-programs" aria-label="Client programs" className="mb-6 rounded-2xl border border-field-line bg-white p-5 scroll-mt-20">
        <h2 className="text-xl font-black">Client programs</h2>
        <p className="mt-1 mb-3 text-sm text-field-muted">Assign workout, nutrition and habit templates independently, or choose several together. Schedule a next program without removing previous records.</p>
        {canAssignPrograms && <ClientProgramForm fixedClient defaultClientId={client.id} testAccountId={marker ? client.id : undefined} clients={[{id:client.id,name:fullName}]} workoutPrograms={templates.filter(p=>p.kind==="WORKOUT" && p.workoutRevisions.some(r=>r.templates.length))} nutritionPrograms={templates.filter(p=>p.kind==="NUTRITION")} habitPrograms={templates.filter(p=>p.kind==="HABIT")} today={weekSunday}/>}
        <div className="grid gap-2 sm:grid-cols-3">
          {assignmentPillars.map(pillar=>{
            const current = effectivePillar(client.programAssignments,pillar,today);
            const upcoming = client.programAssignments.filter(row=>row.status==="ACTIVE" && assignmentDay(row.startsOn)>today && includesPillar(row,pillar)).sort((a,b)=>a.startsOn.valueOf()-b.startsOn.valueOf())[0];
            const title = (row: typeof client.programAssignments[number]) => { const snapshot=parseAssignmentSnapshot(row.templateSnapshot); return pillar==="WORKOUT" ? snapshot?.workout?.name || row.program.name : pillar==="NUTRITION" ? snapshot?.nutrition?.name || row.nutritionProgram?.name : snapshot?.habits?.name || row.habitProgram?.name; };
            return <article key={pillar} className="rounded-lg border border-field-line p-3"><h3 className="font-bold capitalize">{pillar.toLowerCase()}</h3>
              <p className="mt-1 text-sm">{current ? <Link href={`/clients/${client.id}/programs/${current.id}`} className="font-bold underline">{title(current)}</Link> : "Not assigned"}</p>
              {current && <><p className="text-xs text-field-muted">Through {upcoming && assignmentDay(upcoming.startsOn) <= pillarEnd(current,pillar) ? addDays(assignmentDay(upcoming.startsOn),-1) : pillarEnd(current,pillar)}</p><Link href={`/clients/${client.id}/programs/${current.id}`} className="mt-2 inline-block text-sm font-bold underline">Customize {pillar.toLowerCase()}</Link></>}
              {upcoming && <p className="mt-2 text-xs text-field-muted">Next: <Link href={`/clients/${client.id}/programs/${upcoming.id}`} className="font-bold underline">{title(upcoming)}</Link> · {assignmentDay(upcoming.startsOn)}</p>}
            </article>;
          })}
        </div>
        <a href="#program-history" className="mt-3 inline-block text-sm font-bold underline">Program history and customization</a>
      </section>
      </div>
      {canViewReminderInsights(session.user.role) && <ClientReminderStatus actor={session.user} clientId={client.id} includeDue={includeReminderDue} />}

      {canActivatePilot && <PilotLeadActivationButton clientId={client.id} publicSignup={!requiresAthleteInvite()} />}
      <section className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <p className="text-sm text-field-muted">Email</p>
          <strong className="mt-2 block break-all">
            {client.email || "Not supplied"}
          </strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <p className="text-sm text-field-muted">Phone</p>
          <strong className="mt-2 block">
            {client.phone || "Not supplied"}
          </strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <p className="text-sm text-field-muted">Joined</p>
          <strong className="mt-2 block">{date(client.joinedAt)}</strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <p className="text-sm text-field-muted">Onboarding</p>
          <strong className="mt-2 block">
            {client.onboardingAgreement ? "Complete" : "Not complete"}
          </strong>
        </article>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section id="program-history" className="rounded-2xl border border-field-line bg-white p-5 scroll-mt-20">
          <h2 className="text-xl font-black">Program history and customization</h2>
          {client.programAssignments.length ? (
            <div className="mt-3 divide-y divide-[#E4E1D9]">
              {client.programAssignments.map((assignment) => (
                <article key={assignment.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <strong className="block">
                        {[
                          assignment.workoutEnabled
                            ? assignment.program.name
                            : null,
                          parseAssignmentSnapshot(assignment.templateSnapshot)?.nutrition?.name || assignment.nutritionProgram?.name,
                          parseAssignmentSnapshot(assignment.templateSnapshot)?.habits?.name || assignment.habitProgram?.name,
                        ]
                          .filter(Boolean)
                          .join(" + ")}
                      </strong>
                      <span className="text-sm text-field-muted">
                        <strong>{assignmentDisplayState(assignment,client.programAssignments,today).label}</strong> · {date(assignment.startsOn)}
                        {assignment.endsOn ? ` – ${date(assignment.endsOn)}` : ""}{" "}
                        <span>· {assignmentDisplayState(assignment,client.programAssignments,today).detail}</span>{" "}
                        · {assignment._count.workoutSessions} logged workouts
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {canAssignPrograms && <ClientProgramStatusButton assignmentId={assignment.id} active={assignment.status==="ACTIVE"}/>}
                      <Link
                        href={`/clients/${client.id}/programs/${assignment.id}`}
                        className="font-bold text-field-forest underline"
                      >
                        Customize assignment
                      </Link>
                      {assignment.workoutEnabled && (
                        <Link
                          href={`/workouts/programs/${assignment.program.id}`}
                          className="font-bold text-field-forest underline"
                        >
                          Edit workout template
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-field-muted">
              No client programs yet.
            </p>
          )}
        </section>
        <section className="rounded-2xl border border-field-line bg-white p-5">
          <h2 className="text-xl font-black">Goals</h2>
          {client.athleteGoals.length ? (
            <div className="mt-3 divide-y divide-[#E4E1D9]">
              {client.athleteGoals.map((goal) => (
                <article key={goal.id} className="py-3">
                  <strong className="block">{goal.title}</strong>
                  <span className="text-sm text-field-muted">
                    {goal.horizon.replaceAll("_", " ")}
                    {goal.targetDate
                      ? ` · Target ${date(goal.targetDate)}`
                      : ""}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-field-muted">No active goals.</p>
          )}
        </section>
        <section className="rounded-2xl border border-field-line bg-white p-5">
          <h2 className="text-xl font-black">Upcoming schedule</h2>
          {client.calendarEvents.length ? (
            <div className="mt-3 divide-y divide-[#E4E1D9]">
              {client.calendarEvents.map((event) => (
                <article key={event.id} className="py-3">
                  <strong className="block">{event.title}</strong>
                  <time className="text-sm text-field-muted">
                    {event.startsAt.toLocaleString("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "America/New_York",
                    })}
                  </time>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-field-muted">Nothing scheduled.</p>
          )}
        </section>
        <section className="rounded-2xl border border-field-line bg-white p-5">
          <h2 className="text-xl font-black">Recent check-ins</h2>
          {client.checkIns.length ? (
            <div className="mt-3 divide-y divide-[#E4E1D9]">
              {client.checkIns.map((checkIn) => (
                <article key={checkIn.id} className="py-3">
                  <div className="flex justify-between gap-3">
                    <strong>{date(checkIn.submittedAt)}</strong>
                    <span className="text-sm font-bold">
                      {checkIn.reviewedAt ? "Reviewed" : "Needs review"}
                    </span>
                  </div>
                  {checkIn.weekReflection && (
                    <p className="mt-1 line-clamp-2 text-sm text-field-muted">
                      {checkIn.weekReflection}
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-field-muted">No check-ins yet.</p>
          )}
        </section>
        <section className="rounded-2xl border border-field-line bg-white p-5 xl:col-span-2">
          <h2 className="text-xl font-black">Billing</h2>
          {client.invoices.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-field-line text-field-muted">
                    <th className="py-2">Invoice</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Paid</th>
                    <th>Due</th>
                  </tr>
                </thead>
                <tbody>
                  {client.invoices.map((invoice) => (
                    <tr key={invoice.id} className="border-b border-field-line">
                      <td className="py-3 font-bold">{invoice.number}</td>
                      <td>{invoice.status}</td>
                      <td>${(invoice.totalCents / 100).toFixed(2)}</td>
                      <td>${(invoice.amountPaidCents / 100).toFixed(2)}</td>
                      <td>{date(invoice.dueAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-sm text-field-muted">No invoices.</p>
          )}
        </section>
        <section className="rounded-2xl border border-field-line bg-white p-5 xl:col-span-2">
          <h2 className="text-xl font-black">Daily nutrition &amp; habit logs</h2>
          <p className="mt-1 text-sm text-field-muted">Most recent saved entry per item per day, from up to 300 revisions. Unlogged items are not shown.</p>
          {logDays.length ? (
            <div className="mt-3 space-y-3">
              {logDays.map(([dayKey, entries], index) => (
                <details key={dayKey} open={index === 0} className="rounded-xl border border-field-line p-3">
                  <summary className="cursor-pointer text-sm font-black">
                    <time dateTime={dayKey}>{dayKey}</time> · {entries.size} saved {entries.size === 1 ? "entry" : "entries"}
                  </summary>
                  <ul className="mt-2 divide-y divide-[#E7E4DC]">
                    {[...entries.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title)).map((row) => {
                      const unit = row.itemKey.startsWith("metric:") ? row.target?.split(" ").at(-1) : null;
                      return (
                        <li key={row.itemKey} className="grid gap-1 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
                          <div>
                            <strong className="block">{row.title}</strong>
                            <span className="text-xs text-field-muted">{row.kind === "HABIT" ? "Habit" : "Nutrition"}</span>
                          </div>
                          <div className="min-w-0 break-words">
                            <span className="block">Actual: {row.actual == null ? "Not logged" : row.actual + (unit ? " " + unit : "")}</span>
                            {row.target && <span className="block text-xs text-field-muted">Target when logged: {row.target}</span>}
                          </div>
                          <span className="font-semibold">
                            {row.status === "SKIPPED" ? "Skipped" : row.itemKey.startsWith("metric:") && row.actual != null ? "Logged" : row.status === "COMPLETED" ? "Done" : "In progress"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-field-muted">No daily entries saved yet.</p>}
        </section>
        <div id="nutrition" className="space-y-3 xl:col-span-2">
          <NutritionTargetSummary
            targets={effectiveNutrition.targets}
            nextChange={effectiveNutrition.nextChange}
          />
          {!client.optionalCoachingDataOptInAt ? <section className="rounded-2xl border border-field-line bg-white p-5">
            <h2 className="text-xl font-black">Personalized nutrition</h2>
            <p className="mt-1 text-sm text-field-muted">New body measurements and personalized plans are off until the athlete opts in under You → Privacy.</p>
          </section> : <details className="rounded-2xl border border-field-line bg-white">
            <summary className="cursor-pointer px-5 py-3 text-sm font-bold">Edit this client’s targets</summary>
            <NutritionPlanEditor
            clientId={client.id}
            initial={nutritionInitial}
            effectiveTargets={effectiveNutrition.targets}
            inheritedTargets={effectiveNutrition.inheritedTargets}
            programFields={effectiveNutrition.programFields}
            history={client.nutritionHistory.map((item) => ({
              id: item.id,
              createdAt: item.createdAt.toISOString(),
              goal: item.goal,
              caloriesTarget: item.caloriesTarget,
              proteinGrams: item.proteinGrams,
              carbsGrams: item.carbsGrams,
              fatGrams: item.fatGrams,
              weightLb: item.weightLb?.toString() || null,
            }))}
            />
          </details>}
        </div>
        <section className="border-t border-red-200 pt-5 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-black text-red-900">Delete client</h2>
              <p className="mt-1 text-sm text-field-muted">
                For duplicate or test clients. Clients with billing history are protected.
              </p>
            </div>
            <DeleteClientButton
              clientId={client.id}
              clientName={fullName}
              hasBillingHistory={Boolean(client._count.invoices || client._count.subscriptions)}
            />
          </div>
        </section>
      </div>
    </>
  );
}
