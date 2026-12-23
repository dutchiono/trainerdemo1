"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loggedSetSummary, previousWorkoutForMovement, resumeExerciseIndex, splitWorkoutSubstitution, type PreviousWorkoutResult } from "@/lib/workout-history";
import { feedback } from "@/lib/tactile";
import { FlagIssueSheet } from "@/components/client/FlagIssueSheet";
import {
  ExerciseVideoModal,
  ExerciseVideoThumb,
  extractYouTubeId,
} from "@/components/client/ExerciseVideoModal";
import { RestTimerSheet } from "@/components/client/RestTimerSheet";
import { WorkoutNumpadSheet } from "@/components/client/WorkoutNumpadSheet";
import {
  AlternateExerciseSheet,
  type LibraryOption,
} from "@/components/client/AlternateExerciseSheet";
import type {
  ClientExercise,
  ClientSavedSession,
  ClientWorkoutTemplate,
  SetLogItem,
} from "@/lib/client-experience";

type ExerciseDraft = {
  setLogs: SetLogItem[];
  rpe: string;
  rir: string;
  notes: string;
  substitutedName: string | null;
  substitutedVideoUrl: string | null;
};

type NumpadTarget = {
  exerciseId: string;
  setIndex: number;
  field: "load" | "reps";
};

function parseInitialSetCount(setsText: string | null): number {
  if (!setsText) return 3;
  const rangeMatch = setsText.match(/(\d+)\s*[-–to]+\s*(\d+)/i);
  if (rangeMatch) return Math.min(12, Math.max(1, Number(rangeMatch[2])));
  const singleMatch = setsText.match(/(\d+)/);
  if (singleMatch) return Math.min(12, Math.max(1, Number(singleMatch[1])));
  return 2;
}

function parseRestSeconds(restText: string | null): number {
  if (!restText) return 90;
  const minMatch = restText.match(/(\d+(?:\.\d+)?)\s*(?:min|minute)/i);
  if (minMatch) return Math.round(Number(minMatch[1]) * 60);
  const secMatch = restText.match(/(\d+)\s*(?:sec|s\b)/i);
  if (secMatch) return Number(secMatch[1]);
  return 90;
}

function formatRepPreview(sets: string | null, reps: string | null): string {
  if (!reps) return "Prescribed movement";
  const count = parseInitialSetCount(sets);
  const isSimpleNumber = /^\d+(?:\s*[-–]\s*\d+)?$/.test(reps.trim());
  if (isSimpleNumber && count >= 2 && count <= 5) {
    return Array.from({ length: count }, () => `${reps.trim()} reps`).join(", ");
  }
  return reps;
}

function buildInitialDrafts(
  exercises: ClientExercise[],
  savedSession: ClientSavedSession | null,
  library: LibraryOption[],
): Record<string, ExerciseDraft> {
  const savedById = new Map(savedSession?.results.map((r) => [r.exerciseId, r]));
  const libByName = new Map(library.map((item) => [item.name.toLowerCase(), item]));
  const drafts: Record<string, ExerciseDraft> = {};

  for (const ex of exercises) {
    const saved = savedById.get(ex.id);
    const { substitutedName, cleanNotes } = splitWorkoutSubstitution(saved?.notes || "");
    const subMeta = substitutedName ? libByName.get(substitutedName.toLowerCase()) : undefined;

    if (saved && saved.setLogs.length > 0) {
      drafts[ex.id] = {
        setLogs: saved.setLogs,
        rpe: saved.rpe,
        rir: saved.rir,
        notes: cleanNotes,
        substitutedName,
        substitutedVideoUrl: subMeta?.videoUrl || null,
      };
    } else {
      const count = parseInitialSetCount(saved?.actualSets || ex.sets);
      const defaultReps = saved?.actualReps || ex.reps || "";
      const defaultLoad = saved?.load || "";
      drafts[ex.id] = {
        setLogs: Array.from({ length: count }, (_, idx) => ({
          set: idx + 1,
          load: defaultLoad,
          reps: defaultReps,
          completed: Boolean(saved?.completed),
        })),
        rpe: saved?.rpe || "",
        rir: saved?.rir || "",
        notes: cleanNotes,
        substitutedName,
        substitutedVideoUrl: subMeta?.videoUrl || null,
      };
    }
  }

  return drafts;
}

export function ClientWorkoutExperience({
  assignmentId,
  weekNumber,
  sourceDayNumber,
  durationWeeks,
  phaseName,
  template,
  savedSession,
  previousResults,
  canShareOptionalData,
  exerciseLibrary,
  initialActive = false,
}: {
  assignmentId: string;
  weekNumber: number;
  sourceDayNumber?: number;
  durationWeeks: number;
  phaseName: string;
  template: ClientWorkoutTemplate;
  savedSession: ClientSavedSession | null;
  canShareOptionalData: boolean;
  previousResults: Record<string, PreviousWorkoutResult[]>;
  exerciseLibrary: LibraryOption[];
  initialActive?: boolean;
}) {
  const router = useRouter();
  const [activeMode, setActiveMode] = useState(initialActive && template.exercises.length > 0);
  const [activeIndex, setActiveIndex] = useState(() => resumeExerciseIndex(template.exercises, savedSession));
  const [weightUnit, setWeightUnit] = useState<"lb" | "kg">("lb");
  const [drafts, setDrafts] = useState<Record<string, ExerciseDraft>>(() =>
    buildInitialDrafts(template.exercises, savedSession, exerciseLibrary),
  );
  const [videoExercise, setVideoExercise] = useState<ClientExercise | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [numpadTarget, setNumpadTarget] = useState<NumpadTarget | null>(null);
  const [swapExerciseId, setSwapExerciseId] = useState<string | null>(null);
  const [flagExerciseId, setFlagExerciseId] = useState<string | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [painLevel, setPainLevel] = useState<number>(savedSession?.painLevel ?? 0);
  const [sessionNotes, setSessionNotes] = useState(savedSession?.notes || "");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  // Circular Rest Timer state
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [restTotalSeconds, setRestTotalSeconds] = useState(90);
  const [restSheetOpen, setRestSheetOpen] = useState(false);

  const restWasRunning = useRef(false);

  useEffect(() => {
    if (restSecondsLeft > 0) {
      restWasRunning.current = true;
      return;
    }
    if (restWasRunning.current) {
      restWasRunning.current = false;
      feedback("timer");
    }
  }, [restSecondsLeft]);

  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setRestSecondsLeft((current) => {
        if (current <= 1) {
          setRestSheetOpen(false);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restSecondsLeft]);

  const sections = useMemo(() => {
    const warmup = template.exercises.filter((e) => e.section === "Warmup");
    const training = template.exercises.filter((e) => e.section === "Training");
    const result: { title: string; exercises: ClientExercise[] }[] = [];
    if (warmup.length) result.push({ title: "Warmup", exercises: warmup });
    if (training.length) result.push({ title: "Training", exercises: training });
    return result;
  }, [template.exercises]);

  const stats = useMemo(() => {
    let totalSets = 0;
    let doneSets = 0;
    let doneExercises = 0;
    for (const ex of template.exercises) {
      const sets = drafts[ex.id]?.setLogs || [];
      totalSets += sets.length;
      const checked = sets.filter((s) => s.completed).length;
      doneSets += checked;
      if (sets.length > 0 && checked === sets.length) doneExercises += 1;
    }
    return { totalSets, doneSets, doneExercises, totalExercises: template.exercises.length };
  }, [drafts, template.exercises]);

  function getResolvedExercise(ex: ClientExercise): ClientExercise {
    const draft = drafts[ex.id];
    if (!draft?.substitutedName) return ex;
    return {
      ...ex,
      movement: draft.substitutedName,
      videoUrl: draft.substitutedVideoUrl || ex.videoUrl,
    };
  }

  function startRestTimer(seconds: number) {
    const safe = Math.max(15, seconds);
    setRestTotalSeconds(safe);
    setRestSecondsLeft(safe);
    setRestSheetOpen(true);
  }

  function adjustRestTimer(delta: number) {
    setRestSecondsLeft((cur) => {
      const next = Math.max(0, cur + delta);
      if (next > restTotalSeconds) setRestTotalSeconds(next);
      if (next === 0) setRestSheetOpen(false);
      return next;
    });
  }

  function updateSet(
    exerciseId: string,
    setIndex: number,
    patch: Partial<SetLogItem>,
    restHint?: string | null,
  ) {
    setDrafts((current) => {
      const entry = current[exerciseId];
      if (!entry) return current;
      const nextSets = entry.setLogs.map((row, idx) => (idx === setIndex ? { ...row, ...patch } : row));
      return { ...current, [exerciseId]: { ...entry, setLogs: nextSets } };
    });
    if (patch.completed === true) {
      feedback("set");
      startRestTimer(parseRestSeconds(restHint || null));
    }
  }

  function addSet(exerciseId: string) {
    setDrafts((current) => {
      const entry = current[exerciseId];
      if (!entry) return current;
      const last = entry.setLogs[entry.setLogs.length - 1];
      const nextSet: SetLogItem = {
        set: entry.setLogs.length + 1,
        load: last?.load || "",
        reps: last?.reps || "",
        completed: false,
      };
      return { ...current, [exerciseId]: { ...entry, setLogs: [...entry.setLogs, nextSet] } };
    });
  }

  function toggleAllSetsForExercise(exerciseId: string) {
    setDrafts((current) => {
      const entry = current[exerciseId];
      if (!entry) return current;
      const allDone = entry.setLogs.every((s) => s.completed);
      return {
        ...current,
        [exerciseId]: {
          ...entry,
          setLogs: entry.setLogs.map((s) => ({ ...s, completed: !allDone })),
        },
      };
    });
  }

  function updateMeta(
    exerciseId: string,
    patch: Partial<Pick<ExerciseDraft, "rpe" | "rir" | "notes" | "substitutedName" | "substitutedVideoUrl">>,
  ) {
    setDrafts((current) => {
      const entry = current[exerciseId];
      if (!entry) return current;
      return { ...current, [exerciseId]: { ...entry, ...patch } };
    });
  }

  async function persistWorkout(status: "IN_PROGRESS" | "COMPLETED" | "SKIPPED") {
    setSaving(true);
    setError("");
    setToast("");

    const results = template.exercises.map((ex) => {
      const draft = drafts[ex.id];
      const sets = draft?.setLogs || [];
      const completedSets = sets.filter((s) => s.completed);
      const loads = completedSets.map((s) => s.load.trim()).filter(Boolean);
      const repsList = completedSets.map((s) => s.reps.trim()).filter(Boolean);
      const uniqueLoads = [...new Set(loads)];
      const uniqueReps = [...new Set(repsList)];
      const subPrefix = draft?.substitutedName ? `[Substituted: ${draft.substitutedName}] ` : "";
      const combinedNotes = `${subPrefix}${draft?.notes || ""}`.trim();

      return {
        exerciseId: ex.id,
        completed: sets.length > 0 && completedSets.length === sets.length,
        actualSets: completedSets.length ? String(completedSets.length) : "",
        actualReps: uniqueReps.length === 1 ? uniqueReps[0] : repsList.join(", ").slice(0, 80),
        load: uniqueLoads.length === 1
          ? `${uniqueLoads[0]} ${weightUnit}`
          : loads.join(", ").slice(0, 80),
        ...(canShareOptionalData ? {
          rpe: draft?.rpe ? Number(draft.rpe) : null,
          rir: draft?.rir ? Number(draft.rir) : null,
          notes: combinedNotes,
        } : {}),
        setLogs: sets,
      };
    });

    const response = await fetch("/api/workouts/log", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        assignmentId,
        templateId: template.id,
        weekNumber,
        sourceDayNumber,
        status,
        ...(canShareOptionalData ? { painLevel, notes: sessionNotes } : {}),
        results,
      }),
    });

    const payload = (await response.json()) as { error?: string };
    setSaving(false);

    if (!response.ok) {
      setError(payload.error || "Could not save workout.");
      return;
    }

    setFinishOpen(false);
    if (status === "COMPLETED") feedback("done");
    setToast(
      status === "COMPLETED"
        ? "Workout completed and saved!"
        : status === "SKIPPED"
          ? "Workout marked as skipped."
          : "Progress saved.",
    );
    router.refresh();
    if (status === "COMPLETED" || status === "SKIPPED") {
      setActiveMode(false);
    }
  }

  const formatTimer = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  // ============================================================================
  // ACTIVE MID-WORKOUT DECK (Matches all 4 mid-workout screenshots)
  // ============================================================================
  if (activeMode) {
    const currentExercise = template.exercises[activeIndex] || template.exercises[0];
    const resolvedCurrent = getResolvedExercise(currentExercise);
    const currentDraft = drafts[currentExercise.id];
    const currentPrev = previousWorkoutForMovement(previousResults[currentExercise.id], resolvedCurrent.movement);
    const allSetsDone = currentDraft?.setLogs.every((s) => s.completed) ?? false;
    const nextUncheckedSetIdx = currentDraft?.setLogs.findIndex((s) => !s.completed) ?? -1;
    const ytId = extractYouTubeId(resolvedCurrent.videoUrl);
    const showHistory = Boolean(expandedHistory[currentExercise.id]);
    const showNotes = canShareOptionalData && Boolean(expandedNotes[currentExercise.id]);
    const isLastExercise = activeIndex === template.exercises.length - 1;

    // Compute "NEXT UP" for the circular Rest Timer sheet
    const nextUp = (() => {
      if (nextUncheckedSetIdx !== -1) {
        const nextSetRow = currentDraft.setLogs[nextUncheckedSetIdx];
        return {
          exercise: resolvedCurrent,
          label: `Set ${nextUncheckedSetIdx + 1} · ${nextSetRow.reps || currentExercise.reps || "Target reps"}`,
        };
      }
      const nextExercise = template.exercises[activeIndex + 1];
      if (nextExercise) {
        const resolvedNext = getResolvedExercise(nextExercise);
        return {
          exercise: resolvedNext,
          label: `${nextExercise.sets ? `${nextExercise.sets} sets · ` : ""}${nextExercise.reps || "Next movement"}`,
        };
      }
      return null;
    })();

    const activeNumpadValue = numpadTarget
      ? drafts[numpadTarget.exerciseId]?.setLogs[numpadTarget.setIndex]?.[numpadTarget.field] || ""
      : "";
    const activeNumpadLabel = numpadTarget
      ? `Set ${numpadTarget.setIndex + 1} · ${numpadTarget.field === "load" ? "Weight" : "Reps"}`
      : "";

    const swapTargetExercise = swapExerciseId
      ? template.exercises.find((e) => e.id === swapExerciseId) || null
      : null;

    return (
      <div className="space-y-4">
        {/* Top Blue/Accent Logger Header (Image 3) */}
        <header className="sticky top-0 z-30 -mx-4 flex items-center justify-between gap-3 bg-[var(--c-accent)] px-4 py-3 text-[var(--c-accent-on)] shadow-sm">
          <button
            type="button"
            onClick={() => setActiveMode(false)}
            aria-label="Exit active workout"
            className="grid size-9 place-items-center rounded-full bg-black/15 text-lg font-bold transition hover:bg-black/25"
          >
            ✕
          </button>

          <div className="min-w-0 text-center">
            <h1 className="truncate text-base font-black">{currentExercise.section}</h1>
            <p className="text-[11px] font-bold opacity-85">
              Exercise {activeIndex + 1}/{template.exercises.length} · {stats.doneSets}/{stats.totalSets} sets
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (restSecondsLeft > 0) setRestSheetOpen(true);
              else startRestTimer(parseRestSeconds(currentExercise.rest));
            }}
            aria-label="Open rest timer"
            className="flex h-9 items-center gap-1.5 rounded-full bg-black/15 px-3 text-xs font-black transition hover:bg-black/25"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2 2" />
              <path d="M9 2h6" />
            </svg>
            {restSecondsLeft > 0 && <span className="tabular-nums">{formatTimer(restSecondsLeft)}</span>}
          </button>
        </header>

        {toast && (
          <p role="status" className="rounded-xl bg-[var(--c-accent-soft)] px-4 py-2.5 text-sm font-bold text-[var(--c-accent-text)]">
            {toast}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-[var(--c-miss-bg)] px-4 py-2.5 text-sm font-bold text-[var(--c-miss-ink)]">
            {error}
          </p>
        )}

        {/* Single-Exercise Focused Card (Image 3) */}
        <article className="overflow-hidden rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
          {/* Large 16:9 Video Preview Stage */}
          <div className="relative overflow-hidden rounded-2xl bg-field-forest">
            <button
              type="button"
              onClick={() => setVideoExercise(resolvedCurrent)}
              aria-label={`Play movement demo for ${resolvedCurrent.movement}`}
              className="group relative block aspect-video w-full"
            >
              {ytId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
                  alt={resolvedCurrent.movement}
                  className="h-full w-full object-cover opacity-85 transition group-hover:opacity-100"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center p-5 text-center">
                  <span className="text-[11px] font-black uppercase tracking-[0.2em] text-field-mist/70">
                    {currentExercise.intensity || template.sessionFocus}
                  </span>
                  <span className="mt-14 text-xs font-semibold text-white/60">
                    Tap to view cues &amp; demo slot
                  </span>
                </div>
              )}

              {/* Center Play Button */}
              <span className="absolute inset-0 grid place-items-center bg-black/15">
                <span className="grid size-14 place-items-center rounded-full bg-white/95 text-[var(--c-accent)] shadow-lg transition group-hover:scale-105">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="ml-1 size-6">
                    <path d="M8 5.14v14l11-7-11-7z" />
                  </svg>
                </span>
              </span>
            </button>

            {/* Info 'i' Badge bottom-right */}
            <button
              type="button"
              onClick={() => setVideoExercise(resolvedCurrent)}
              aria-label="Exercise instructions and cues"
              className="absolute bottom-3 right-3 grid size-7 place-items-center rounded-full bg-black/55 text-xs font-black italic text-white backdrop-blur hover:bg-black/75"
            >
              i
            </button>
          </div>

          {/* Tappable Exercise Name Pill -> Opens Alternate Exercise Picker (Image 4) */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {canShareOptionalData ? <button
              type="button"
              onClick={() => setSwapExerciseId(currentExercise.id)}
              className="inline-flex max-w-full items-center gap-2 rounded-xl bg-[var(--c-surface-muted)] px-3.5 py-2 text-left transition hover:ring-2 hover:ring-[var(--c-accent)]"
            >
              <strong className="truncate text-lg font-black text-[var(--c-ink)]">
                {resolvedCurrent.movement}
              </strong>
              <svg viewBox="0 0 24 24" fill="currentColor" className="size-4 shrink-0 text-[var(--c-accent)]">
                <path d="M7 10l5 5 5-5H7z" />
              </svg>
            </button> : (
              <strong className="max-w-full break-words text-lg font-black text-[var(--c-ink)]">{resolvedCurrent.movement}</strong>
            )}
            {currentDraft?.substitutedName && (
              <span className="rounded-full bg-[var(--c-accent-soft)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--c-accent-text)]">
                Alternate
              </span>
            )}
          </div>

          {/* Action Icon Row: History, Notes, Add Set, Rest */}
          <div className="mt-3 flex items-center gap-4 text-[var(--c-muted)]">
            <button
              type="button"
              onClick={() =>
                setExpandedHistory((cur) => ({ ...cur, [currentExercise.id]: !cur[currentExercise.id] }))
              }
              title="Previous log history"
              aria-label="Toggle history"
              aria-expanded={showHistory}
              className={`inline-flex items-center gap-1 text-xs font-bold transition ${
                showHistory ? "text-[var(--c-accent)]" : "hover:text-[var(--c-ink)]"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
                <path d="M12 7v5l3 2" />
              </svg>
            </button>

            {canShareOptionalData && <button
              type="button"
              onClick={() =>
                setExpandedNotes((cur) => ({ ...cur, [currentExercise.id]: !cur[currentExercise.id] }))
              }
              title="Cues, RPE/RIR, and coach notes"
              aria-label="Toggle cues and notes"
              className={`inline-flex items-center gap-1 text-xs font-bold transition ${
                showNotes ? "text-[var(--c-accent)]" : "hover:text-[var(--c-ink)]"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </button>}

            <button
              type="button"
              onClick={() => addSet(currentExercise.id)}
              title="Add set"
              aria-label="Add set"
              className="inline-flex items-center gap-1 text-xs font-bold transition hover:text-[var(--c-ink)]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="M6.5 6.5 17.5 17.5" />
                <path d="m18 22 4-4" />
                <path d="m2 6 4-4" />
                <path d="m3 10 7-7" />
                <path d="m14 21 7-7" />
              </svg>
              <span>+Set</span>
            </button>

            {canShareOptionalData && <button
              type="button"
              onClick={() => setFlagExerciseId(currentExercise.id)}
              title="Report pain or a problem"
              aria-label="Report pain or a problem"
              className="ml-auto text-xs font-bold text-[var(--c-muted)] hover:text-[var(--c-ink)]"
            >
              Flag
            </button>}

            {canShareOptionalData && <button
              type="button"
              onClick={() => setSwapExerciseId(currentExercise.id)}
              title="Swap exercise"
              aria-label="Swap exercise"
              className="ml-4 text-xs font-bold text-[var(--c-accent)] hover:underline"
            >
              Swap
            </button>}
          </div>

          <div className="mt-2.5 space-y-1 border-b border-[var(--c-border)] pb-3 text-xs text-[var(--c-muted)]">
            <p>
              <strong className="text-[var(--c-ink)]">Target: </strong>
              {[
                currentExercise.sets && `${currentExercise.sets} sets`,
                currentExercise.reps && `${currentExercise.reps} reps`,
                currentExercise.target,
                currentExercise.intensity,
                currentExercise.rest && `Rest: ${currentExercise.rest}`,
              ].filter(Boolean).join(" · ") || "Log each working set below"}
            </p>
            <p>
              <strong className="text-[var(--c-ink)]">Last logged{currentPrev ? ` (week ${currentPrev.weekNumber})` : ""}: </strong>
              {currentPrev ? loggedSetSummary(currentPrev.result) : "No prior load or reps for this movement."}
            </p>
          </div>

          {(currentExercise.intensityDescription || currentExercise.cues || currentExercise.intent) && (
            <div className="mt-3 space-y-2 rounded-2xl bg-[var(--c-accent-soft)] px-3.5 py-3 text-xs text-[var(--c-ink)]">
              {currentExercise.intensityDescription && (
                <p>
                  <strong className="text-[var(--c-accent-text)]">Intensity reference: </strong>
                  {currentExercise.intensityDescription}
                </p>
              )}
              {currentExercise.cues && (
                <p>
                  <strong className="text-[var(--c-accent-text)]">Cues: </strong>
                  {currentExercise.cues}
                </p>
              )}
              {currentExercise.intent && (
                <p>
                  <strong className="text-[var(--c-accent-text)]">Intent: </strong>
                  {currentExercise.intent}
                </p>
              )}
            </div>
          )}

          {/* Expandable Previous-Week History */}
          {showHistory && (
            <div className="mt-3 rounded-2xl bg-[var(--c-surface-muted)] px-3.5 py-2.5 text-xs">
              {currentPrev ? (
                <>
                  <p className="font-black text-[var(--c-accent)]">
                    Last logged (Week {currentPrev.weekNumber})
                  </p>
                  <p className="mt-1 text-[var(--c-ink)]">
                    {[
                      currentPrev.result.actualSets && `${currentPrev.result.actualSets} sets`,
                      currentPrev.result.actualReps && `${currentPrev.result.actualReps} reps`,
                      currentPrev.result.load && `Load: ${currentPrev.result.load}`,
                      currentPrev.result.rpe && `RPE ${currentPrev.result.rpe}`,
                      currentPrev.result.rir && `RIR ${currentPrev.result.rir}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Completed"}
                  </p>
                  {currentPrev.result.notes && (
                    <p className="mt-1 italic text-[var(--c-muted)]">&ldquo;{currentPrev.result.notes}&rdquo;</p>
                  )}
                </>
              ) : (
                <p className="text-[var(--c-muted)]">No previous log for this movement yet.</p>
              )}
            </div>
          )}

          {/* Expandable RPE/RIR & Note */}
          {showNotes && (
            <div className="mt-3 space-y-2.5 rounded-2xl bg-[var(--c-surface-muted)] p-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.5"
                  placeholder="RPE (0-10)"
                  value={currentDraft?.rpe || ""}
                  onChange={(e) => updateMeta(currentExercise.id, { rpe: e.target.value })}
                  className="rounded-xl border border-[var(--c-border)] bg-[var(--c-input-bg)] px-3 py-2 text-xs text-[var(--c-ink)]"
                />
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.5"
                  placeholder="RIR (0-10)"
                  value={currentDraft?.rir || ""}
                  onChange={(e) => updateMeta(currentExercise.id, { rir: e.target.value })}
                  className="rounded-xl border border-[var(--c-border)] bg-[var(--c-input-bg)] px-3 py-2 text-xs text-[var(--c-ink)]"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Add a note for your coach about this exercise…"
                value={currentDraft?.notes || ""}
                onChange={(e) => updateMeta(currentExercise.id, { notes: e.target.value })}
                className="w-full rounded-xl border border-[var(--c-border)] bg-[var(--c-input-bg)] px-3 py-2 text-xs text-[var(--c-ink)]"
              />
            </div>
          )}

          {/* Set Table (SET | LB ▾ | REPS | ✓) matching Image 3 */}
          <div className="mt-4 overflow-hidden rounded-2xl bg-[var(--c-surface-muted)]/60 py-2">
            <div className="grid grid-cols-[48px_1fr_1fr_52px] items-center px-2 pb-2 text-center text-[11px] font-black uppercase tracking-wider text-[var(--c-muted)]">
              <span>Set</span>
              <button
                type="button"
                onClick={() => setWeightUnit((u) => (u === "lb" ? "kg" : "lb"))}
                className="inline-flex items-center justify-center gap-0.5 font-black uppercase text-[var(--c-muted)] hover:text-[var(--c-ink)]"
              >
                <span>{weightUnit}</span>
                <span className="text-[10px]">▾</span>
              </button>
              <span>Reps</span>
              <span className="sr-only">Complete</span>
            </div>

            <div className="divide-y divide-[var(--c-border)]/70">
              {(currentDraft?.setLogs || []).map((row, idx) => {
                const isNextActive = idx === nextUncheckedSetIdx;
                return (
                  <div
                    key={row.set}
                    className={`relative grid grid-cols-[48px_1fr_1fr_52px] items-center px-2 py-2.5 transition ${
                      row.completed ? "bg-[var(--c-accent-soft)]/50" : ""
                    }`}
                  >
                    {/* Active-row left accent indicator (Image 3) */}
                    {isNextActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1.5 left-0 top-1.5 w-1 rounded-r-full bg-[var(--c-accent)]"
                      />
                    )}

                    <span className="text-center text-sm font-black text-[var(--c-ink)]">
                      {idx + 1}
                    </span>

                    {/* Tappable Load cell -> opens Numpad Sheet (Image 1) */}
                    <button
                      type="button"
                      onClick={() =>
                        setNumpadTarget({ exerciseId: currentExercise.id, setIndex: idx, field: "load" })
                      }
                      className={`mx-1.5 rounded-xl py-2 text-center text-base font-bold transition hover:bg-[var(--c-surface)] ${
                        row.load ? "text-[var(--c-ink)]" : "text-[var(--c-muted)]"
                      }`}
                    >
                      {row.load || "—"}
                    </button>

                    {/* Tappable Reps cell -> opens Numpad Sheet (Image 1) */}
                    <button
                      type="button"
                      onClick={() =>
                        setNumpadTarget({ exerciseId: currentExercise.id, setIndex: idx, field: "reps" })
                      }
                      className={`mx-1.5 rounded-xl py-2 text-center text-base font-bold transition hover:bg-[var(--c-surface)] ${
                        isNextActive
                          ? "text-[var(--c-accent)]"
                          : row.reps
                            ? "text-[var(--c-ink)]"
                            : "text-[var(--c-muted)]"
                      }`}
                    >
                      {row.reps || currentExercise.reps || "—"}
                    </button>

                    {/* Circular Check-off Button */}
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(
                          currentExercise.id,
                          idx,
                          { completed: !row.completed },
                          currentExercise.rest,
                        )
                      }
                      aria-label={`Mark set ${idx + 1} ${row.completed ? "incomplete" : "complete"}`}
                      className={`mx-auto grid size-9 place-items-center rounded-full transition ${
                        row.completed
                          ? "bg-[var(--c-accent)] text-[var(--c-accent-on)] shadow-xs"
                          : "bg-[var(--c-border)]/70 text-[var(--c-surface)] hover:bg-[var(--c-accent)]/40"
                      }`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mark All button (Image 3) */}
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => toggleAllSetsForExercise(currentExercise.id)}
              className="text-sm font-bold text-[var(--c-accent)] hover:underline"
            >
              {allSetsDone ? "Unmark All" : "Mark All"}
            </button>
          </div>
        </article>

        {/* Dot Pagination + Prev / Next / Done Bar */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Exercises in workout">
            {template.exercises.map((ex, idx) => {
              const exSets = drafts[ex.id]?.setLogs || [];
              const exDone = exSets.length > 0 && exSets.every((s) => s.completed);
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Go to ${ex.movement}`}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`h-2.5 rounded-full transition-all ${
                    isCurrent
                      ? "w-6 bg-[var(--c-accent)]"
                      : exDone
                        ? "w-2.5 bg-[var(--c-accent)]/55"
                        : "w-2.5 bg-[var(--c-border)]"
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] px-4 py-3 text-sm font-bold text-[var(--c-ink)] disabled:opacity-35"
            >
              ‹ Prev
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void persistWorkout("IN_PROGRESS")}
              className="rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] px-4 py-3 text-sm font-bold text-[var(--c-muted)] disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>

            {isLastExercise ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setFinishOpen(true)}
                className="flex-1 rounded-full bg-[var(--c-accent)] px-6 py-3 text-sm font-black text-[var(--c-accent-on)] shadow-md transition hover:opacity-95"
              >
                Finish Workout
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveIndex((i) => Math.min(template.exercises.length - 1, i + 1))}
                className="flex-1 rounded-full bg-[var(--c-accent)] px-6 py-3 text-sm font-black text-[var(--c-accent-on)] shadow-md transition hover:opacity-95"
              >
                Next Exercise ›
              </button>
            )}
          </div>

          {!isLastExercise && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setFinishOpen(true)}
                className="text-xs font-bold text-[var(--c-muted)] hover:text-[var(--c-ink)]"
              >
                Finish &amp; submit workout now
              </button>
            </div>
          )}
        </div>

        {/* Image 1: Custom Numeric Keypad Sheet */}
        <WorkoutNumpadSheet
          open={Boolean(numpadTarget)}
          field={numpadTarget?.field || "load"}
          label={activeNumpadLabel}
          value={activeNumpadValue}
          unit={weightUnit}
          onChangeValue={(next) => {
            if (!numpadTarget) return;
            updateSet(numpadTarget.exerciseId, numpadTarget.setIndex, {
              [numpadTarget.field]: next,
            });
          }}
          onToggleUnit={() => setWeightUnit((u) => (u === "lb" ? "kg" : "lb"))}
          onDone={() => setNumpadTarget(null)}
        />

        {/* Image 2: Circular Rest Timer Sheet */}
        <RestTimerSheet
          open={restSheetOpen}
          secondsLeft={restSecondsLeft}
          totalSeconds={restTotalSeconds}
          nextUp={nextUp}
          onAdjust={adjustRestTimer}
          onMinimize={() => setRestSheetOpen(false)}
          onSkip={() => {
            setRestSecondsLeft(0);
            setRestSheetOpen(false);
          }}
          onOpenVideo={(ex) => setVideoExercise(ex)}
        />

        {/* Image 4: Alternate Exercise Picker Sheet */}
        <AlternateExerciseSheet
          open={Boolean(swapTargetExercise)}
          originalMovement={swapTargetExercise?.movement || ""}
          activeMovement={
            swapTargetExercise
              ? drafts[swapTargetExercise.id]?.substitutedName || swapTargetExercise.movement
              : ""
          }
          library={exerciseLibrary}
          onSelect={(option, reason) => {
            if (!swapTargetExercise) return;
            updateMeta(swapTargetExercise.id, {
              substitutedName: option.name,
              substitutedVideoUrl: option.videoUrl,
            });
            feedback("select");
            const pain = /pain|injur/i.test(reason);
            void fetch("/api/alerts", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                type: pain ? "INJURY_PAIN" : "EXERCISE_SUBSTITUTED",
                workoutTemplateId: template.id,
                weekNumber,
                originalMovement: swapTargetExercise.movement,
                substitutedMovement: option.name,
                reason,
              }),
            }).then(() => setToast("Coach notified of your swap."));
          }}
          onReset={() => {
            if (!swapTargetExercise) return;
            updateMeta(swapTargetExercise.id, {
              substitutedName: null,
              substitutedVideoUrl: null,
            });
          }}
          onClose={() => setSwapExerciseId(null)}
        />

        {/* Flag pain or a problem to the coach */}
        <FlagIssueSheet
          open={Boolean(flagExerciseId)}
          movement={
            (flagExerciseId &&
              (drafts[flagExerciseId]?.substitutedName ||
                template.exercises.find((e) => e.id === flagExerciseId)?.movement)) ||
            ""
          }
          templateId={template.id}
          weekNumber={weekNumber}
          onClose={() => setFlagExerciseId(null)}
          onSent={() => setToast("Sent to your coach.")}
        />

        {/* Finish Workout Sheet */}
        {finishOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Finish workout"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-xs sm:items-center"
            onClick={() => setFinishOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6 text-[var(--c-ink)] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">
                Finish Session
              </p>
              <h2 className="mt-1 text-2xl font-black">{template.name}</h2>
              <p className="mt-1 text-sm text-[var(--c-muted)]">
                {stats.doneSets} of {stats.totalSets} sets checked off · {stats.doneExercises}/{stats.totalExercises} exercises complete
              </p>

              {canShareOptionalData ? <div className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-sm font-bold">
                    <label htmlFor="finish-pain">Pain / irritation level</label>
                    <span className="text-[var(--c-accent)]">{painLevel} / 10</span>
                  </div>
                  <input
                    id="finish-pain"
                    type="range"
                    min="0"
                    max="10"
                    value={painLevel}
                    onChange={(e) => setPainLevel(Number(e.target.value))}
                    className="mt-2 w-full accent-[var(--c-accent)]"
                  />
                  <div className="flex justify-between text-[11px] text-[var(--c-muted)]">
                    <span>0 · Pain-free</span>
                    <span>10 · Severe</span>
                  </div>
                </div>

                <div>
                  <label htmlFor="finish-notes" className="block text-sm font-bold">
                    Session notes for your coach
                  </label>
                  <textarea
                    id="finish-notes"
                    rows={3}
                    value={sessionNotes}
                    onChange={(e) => setSessionNotes(e.target.value)}
                    placeholder="How did the weights feel? Any wins or adjustments?"
                    className="mt-1.5 w-full rounded-2xl border border-[var(--c-border)] bg-[var(--c-input-bg)] px-3.5 py-2.5 text-sm text-[var(--c-ink)]"
                  />
                </div>
              </div>: <p className="mt-4 text-sm text-[var(--c-muted)]">Optional pain and notes are off. You can still save this workout. <Link href="/profile#privacy" className="font-bold underline">Privacy settings</Link></p>}

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persistWorkout("COMPLETED")}
                  className="w-full rounded-full bg-[var(--c-accent)] px-6 py-3.5 text-sm font-black text-[var(--c-accent-on)] shadow-md disabled:opacity-50"
                >
                  {saving ? "Saving workout…" : "Complete & Save Workout"}
                </button>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void persistWorkout("SKIPPED")}
                    className="rounded-full px-4 py-2 text-xs font-bold text-[var(--c-miss-ink)] hover:underline"
                  >
                    Mark as skipped
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinishOpen(false)}
                    className="rounded-full px-4 py-2 text-xs font-bold text-[var(--c-muted)]"
                  >
                    Keep editing
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <ExerciseVideoModal exercise={videoExercise} onClose={() => setVideoExercise(null)} />
      </div>
    );
  }

  // ============================================================================
  // WORKOUT PREVIEW / OVERVIEW MODE
  // ============================================================================
  return (
    <div className="space-y-5">
      {/* Bold Workout Banner Header */}
      <section className="relative -mx-4 -mt-5 overflow-hidden bg-field-forest px-5 pb-6 pt-5 text-white">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-1 select-none text-center text-6xl font-black uppercase tracking-[0.14em] text-white/[0.06]"
        >
          {template.sessionFocus}
        </span>

        <div className="relative flex items-center justify-between">
          <Link
            href="/workouts"
            aria-label="Back to Training"
            className="grid size-9 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>

          <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-wide text-field-mist">
            Week {weekNumber} of {durationWeeks} · {template.dayLabel}{sourceDayNumber ? ` · Original day: ${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][sourceDayNumber-1]}` : ""}
          </span>
        </div>

        <div className="relative mt-5">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-field-mist">
            {phaseName} · {template.sessionFocus}
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">{template.name}</h1>
          {template.purpose && <p className="mt-1 text-sm text-white/75">{template.purpose}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-white/10 px-3 py-1">
              {template.exercises.length} exercises
            </span>
            {savedSession?.status === "COMPLETED" && (
              <span className="rounded-full bg-field-mist px-3 py-1 text-field-forest">
                Completed ✓
              </span>
            )}
            {savedSession?.status === "IN_PROGRESS" && (
              <span className="rounded-full bg-white/20 px-3 py-1 text-white">
                In progress ({stats.doneSets}/{stats.totalSets} sets)
              </span>
            )}
          </div>
        </div>
      </section>

      {toast && (
        <p role="status" className="rounded-2xl bg-[var(--c-accent-soft)] px-4 py-3 text-sm font-bold text-[var(--c-accent-text)]">
          {toast}
        </p>
      )}

      {/* Exercise Sections with Vertical Timeline */}
      <div className="space-y-6">
        {sections.map((section) => (
          <section key={section.title} className="relative pl-5">
            <span
              aria-hidden="true"
              className="absolute bottom-2 left-[5px] top-3 w-px border-l border-dashed border-[var(--c-border)]"
            />
            <div className="mb-3 flex items-center gap-2">
              <span className="absolute left-0 size-2.5 rounded-full bg-[var(--c-accent)]" />
              <h2 className="text-lg font-black text-[var(--c-ink)]">{section.title}</h2>
            </div>

            <div className="space-y-3">
              {section.exercises.map((exercise) => {
                const resolved = getResolvedExercise(exercise);
                const draft = drafts[exercise.id];
                const isDone = draft?.setLogs.length > 0 && draft.setLogs.every((s) => s.completed);
                const exIndex = template.exercises.findIndex((item) => item.id === exercise.id);

                return (
                  <div
                    key={exercise.id}
                    className="flex items-center gap-3.5 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-3 shadow-[var(--c-shadow)]"
                  >
                    <ExerciseVideoThumb exercise={resolved} onOpen={() => setVideoExercise(resolved)} />

                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndex(Math.max(0, exIndex));
                        setActiveMode(true);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <strong className="block text-[15px] font-black leading-snug text-[var(--c-ink)]">
                        {resolved.movement}
                      </strong>
                      <p className="mt-0.5 text-xs text-[var(--c-muted)]">
                        {formatRepPreview(exercise.sets, exercise.reps)}
                      </p>
                      {(exercise.target || exercise.intensity || exercise.rest) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {exercise.intensity && (
                            <span className="rounded-lg bg-[var(--c-accent-soft)] px-2 py-1 text-[10px] font-bold leading-snug text-[var(--c-accent-text)]">
                              <strong className="uppercase tracking-wide">{exercise.intensity}</strong>
                              {exercise.intensityDescription && ` — ${exercise.intensityDescription}`}
                            </span>
                          )}
                          {exercise.target && (
                            <span className="rounded-full bg-[var(--c-surface-muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--c-muted)]">
                              {exercise.target}
                            </span>
                          )}
                          {exercise.rest && (
                            <span className="rounded-full bg-[var(--c-surface-muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--c-muted)]">
                              {exercise.rest}
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    <div className="shrink-0 text-right">
                      {isDone ? (
                        <span className="grid size-7 place-items-center rounded-full bg-[var(--c-accent)] text-[var(--c-accent-on)]">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                      ) : (
                        <span className="text-sm font-black text-[var(--c-muted)]">
                          {exercise.sets ? `x${exercise.sets}` : ""}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Sticky Start Workout CTA */}
      <div className="sticky bottom-20 z-20 pt-2">
        <button
          type="button"
          onClick={() => {
            setActiveIndex(resumeExerciseIndex(template.exercises, savedSession));
            setActiveMode(true);
          }}
          disabled={template.exercises.length === 0}
          className="w-full rounded-full bg-[var(--c-accent)] px-6 py-4 text-base font-black text-[var(--c-accent-on)] shadow-lg transition hover:opacity-95 disabled:opacity-55"
        >
          {template.exercises.length === 0
            ? "No exercises assigned"
            : savedSession?.status === "COMPLETED"
            ? "Review / Edit Workout Log"
            : savedSession?.status === "IN_PROGRESS"
              ? "Resume Workout"
              : "Start Workout"}
        </button>
      </div>

      <ExerciseVideoModal exercise={videoExercise} onClose={() => setVideoExercise(null)} />
    </div>
  );
}
