import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getViewMode } from "@/lib/view-mode";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { assignmentWeekStart, addDays } from "@/lib/calendar-day-key";
import { assignmentDay, effectivePillar, pillarEnd } from "@/lib/effective-assignments";

const DAY = 86_400_000;

function dateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function displayDate(value: Date) {
  return value.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function RoadmapPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/workouts");

  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: session.user.organizationId },
    select: { timezone: true },
  });
  const client = await prisma.client.findFirst({
    where: {
      organizationId: session.user.organizationId,
      ...(session.user.role === "CLIENT"
        ? { userId: session.user.id }
        : { id: view.previewClientId || "" }),
    },
    select: {
      firstName: true,
      assignedTrainer: { select: { name: true } },
      programAssignments: {
        where: { workoutEnabled: true },
        orderBy: [{startsOn:"asc"},{createdAt:"asc"},{id:"asc"}],
        select: {
          id: true,
          createdAt:true,
          workoutEnabled:true,
          nutritionProgramId:true,
          habitProgramId:true,
          status: true,
          startsOn: true,
          endsOn: true,
          trackKey: true,
          weekOffset: true,
          templateSnapshot: true,
          program: {
            select: {
              name: true,
              description: true,
              durationWeeks: true,
              workoutRevisions: {
                where: { active: true },
                orderBy: { startWeek: "asc" },
                select: {
                  id: true,
                  phaseName: true,
                  phaseOverview: true,
                  phaseGoal: true,
                  phaseStage: true,
                  startWeek: true,
                  endWeek: true,
                  trackKey: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!client)
    return (
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
        <h1 className="text-2xl font-black">Phase calendar</h1>
        <p className="mt-2 text-[var(--c-muted)]">
          No athlete profile is linked yet.
        </p>
      </div>
    );

  const todayKey = dateKey(new Date(), organization.timezone);
  const today = new Date(`${todayKey}T12:00:00Z`);
  const assignments=client.programAssignments.filter(a=>!(a.status==="CANCELLED" && a.endsOn && assignmentDay(a.endsOn)<assignmentDay(a.startsOn)));
  const effective=effectivePillar(assignments,"WORKOUT",todayKey);
  const phases = assignments
    .flatMap((assignment,index) => {
      const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
      const allRevisions =
        snapshot?.workout?.workoutRevisions ||
        assignment.program.workoutRevisions;
      const trackRevisions = allRevisions.filter(
        (revision) => revision.trackKey === assignment.trackKey,
      );
      const revisions = allRevisions.filter(
        (revision) =>
          revision.trackKey === assignment.trackKey ||
          (revision.trackKey === "STANDARD" &&
            !trackRevisions.some(
              (track) =>
                track.startWeek <= revision.endWeek &&
                track.endWeek >= revision.startWeek,
            )),
      );
      const first=assignmentDay(assignment.startsOn);
      const anchor=assignmentWeekStart(first,snapshot?.weekStartsSunday);
      const later=assignments[index+1];
      const endOfPlan=pillarEnd(assignment,"WORKOUT");
      const nextCutoff=later ? addDays(assignmentDay(later.startsOn),-1) : endOfPlan;
      const effectiveEnd=nextCutoff<endOfPlan?nextCutoff:endOfPlan;
      return revisions.flatMap(revision=>{
        const nominalStart=addDays(anchor,(revision.startWeek-1-assignment.weekOffset)*7);
        const nominalEnd=addDays(anchor,(revision.endWeek-assignment.weekOffset)*7-1);
        const startKey=nominalStart<first?first:nominalStart;
        const endKey=nominalEnd<effectiveEnd?nominalEnd:effectiveEnd;
        if (endKey<startKey) return [];
        const startsOn=new Date(startKey+"T12:00:00Z"),end=new Date(endKey+"T12:00:00Z");
        const totalDays=Math.round((end.valueOf()-startsOn.valueOf())/DAY)+1;
        const durationWeeks=Math.ceil(totalDays/7);
        const state=startsOn>today?"UPCOMING":end<today||effective?.id!==assignment.id?"COMPLETED":"CURRENT";
        const elapsed=Math.max(0,Math.floor((today.valueOf()-startsOn.valueOf())/DAY)+1);
        return [{...assignment,phaseKey:assignment.id+":"+revision.id,startsOn,durationWeeks,end,revision,state,
          progress:state==="COMPLETED"?100:state==="UPCOMING"?0:Math.min(100,Math.round(elapsed/totalDays*100))}];
      });

    })
    .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime());
  const visiblePhases = phases.filter(
    (phase) => phase.end >= new Date(today.getTime() - 90 * DAY),
  );
  const current = phases.find((phase) => phase.state === "CURRENT") || null;
  const upcoming = phases.filter((phase) => phase.state === "UPCOMING");
  const planningDate = current
    ? new Date(current.end.getTime() - 7 * DAY)
    : null;

  function labelFor(phase: (typeof phases)[number]) {
    if (phase.state === "CURRENT") return "Current phase";
    if (phase.state === "COMPLETED") return "Completed phase";
    const index = upcoming.findIndex((item) => item.phaseKey === phase.phaseKey);
    return index === 0
      ? "Next phase"
      : index === 1
        ? "Following phase"
        : "Later phase";
  }

  const missingFuture = Math.max(0, 2 - upcoming.length);

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.75rem] font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">
            Training roadmap
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-[var(--c-ink)]">
            Your phase calendar
          </h1>
          <p className="mt-2 max-w-xl text-base text-[var(--c-muted)]">
            See what you are building now, what comes next, and when you and
            your coach will review the plan.
          </p>
        </div>
        <ThemeToggleButton compact />
      </header>

      {current && (
        <section className="overflow-hidden rounded-3xl bg-field-forest p-6 text-white shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-black uppercase tracking-[0.15em] text-field-mist">
                Current phase
              </p>
              <h2 className="mt-2 text-3xl font-black">
                {current.revision?.phaseName || current.program.name}
              </h2>
              <p className="mt-2 max-w-2xl text-base text-white/80">
                {current.revision?.phaseGoal ||
                  current.revision?.phaseOverview ||
                  current.program.description ||
                  "Keep building toward the next milestone."}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-4 py-3 text-right">
              <strong className="block text-2xl">{current.progress}%</strong>
              <span className="text-sm text-white/70">of phase</span>
            </div>
          </div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-field-mist"
              style={{ width: `${current.progress}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-white/75">
            <span>
              {displayDate(current.startsOn)} – {displayDate(current.end)}
            </span>
            <span>{current.durationWeeks} weeks</span>
          </div>
        </section>
      )}

      {!current && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
          <h2 className="text-xl font-black text-[var(--c-ink)]">
            Your next phase is being prepared.
          </h2>
          <p className="mt-2 text-base text-[var(--c-muted)]">
            Once the coach assigns the plan, its dates and goals will appear
            here.
          </p>
        </section>
      )}

      <section>
        <div className="mb-3">
          <h2 className="text-xl font-black text-[var(--c-ink)]">
            The road ahead
          </h2>
          <p className="mt-1 text-sm text-[var(--c-muted)]">
            Each phase builds on the work before it.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {visiblePhases.map((phase) => (
            <article
              key={phase.phaseKey}
              className={`relative overflow-hidden rounded-2xl border p-5 ${phase.state === "CURRENT" ? "border-[var(--c-accent)] bg-[var(--c-accent-soft)]" : "border-[var(--c-border)] bg-[var(--c-surface)]"}`}
            >
              <div className="absolute left-0 top-0 h-1 w-full bg-[var(--c-border)]">
                <div
                  className="h-full bg-[var(--c-accent)]"
                  style={{ width: `${phase.progress}%` }}
                />
              </div>
              <p className="text-sm font-black uppercase tracking-[0.12em] text-[var(--c-accent)]">
                {labelFor(phase)}
              </p>
              <h3 className="mt-2 text-xl font-black text-[var(--c-ink)]">
                {phase.revision?.phaseName || phase.program.name}
              </h3>
              <p className="mt-1 text-sm font-bold text-[var(--c-muted)]">
                {displayDate(phase.startsOn)} – {displayDate(phase.end)} ·{" "}
                {phase.durationWeeks} weeks
              </p>
              <p className="mt-4 text-base leading-relaxed text-[var(--c-ink)]">
                {phase.revision?.phaseGoal ||
                  phase.revision?.phaseOverview ||
                  phase.program.description ||
                  "Goals will be confirmed before this phase begins."}
              </p>
            </article>
          ))}
          {Array.from({ length: missingFuture }, (_, index) => (
            <article
              key={`placeholder-${index}`}
              className="rounded-2xl border border-dashed border-[var(--c-border)] bg-[var(--c-surface-muted)] p-5"
            >
              <p className="text-sm font-black uppercase tracking-[0.12em] text-[var(--c-muted)]">
                {upcoming.length + index === 0
                  ? "Next phase"
                  : "Following phase"}
              </p>
              <h3 className="mt-2 text-xl font-black text-[var(--c-ink)]">
                To plan together
              </h3>
              <p className="mt-3 text-base text-[var(--c-muted)]">
                Your results, preferences, and goals will shape what belongs
                here.
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <p className="text-sm font-black uppercase tracking-[0.12em] text-[var(--c-accent)]">
          Next planning conversation
        </p>
        <h2 className="mt-2 text-xl font-black text-[var(--c-ink)]">
          {upcoming[0]
            ? `${upcoming[0].revision?.phaseName || upcoming[0].program.name} begins ${displayDate(upcoming[0].startsOn)}`
            : planningDate
              ? `Review window begins ${displayDate(planningDate)}`
              : "Set the next direction with your coach"}
        </h2>
        <p className="mt-2 text-base text-[var(--c-muted)]">
          Review progress, decide what you want to pursue next, and confirm
          whether the next phase still fits your life.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/onboarding?step=goals"
            className="rounded-full bg-[var(--c-accent)] px-4 py-2.5 text-sm font-black text-[var(--c-accent-on)]"
          >
            Review my goals
          </Link>
          <Link
            href="/coaching"
            className="rounded-full border border-[var(--c-border)] px-4 py-2.5 text-sm font-black text-[var(--c-ink)]"
          >
            Back to coaching
          </Link>
        </div>
      </section>
    </div>
  );
}
