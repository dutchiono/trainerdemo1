"use client";

import { useMemo, useState } from "react";

type Reference = { type: "SESSION_FOCUS" | "INTENSITY"; name: string; intent: string; purpose: string };
type Exercise = {
  name: string;
  focus: string;
  role: string;
  subcategory: string;
  equipment: string;
  notes: string;
  cues: string;
  intent: string;
  defaultRest: string;
  defaultIntensity: string;
  defaultTarget: string;
  videoUrl: string;
};

const FOCUS_PRESETS = ["Legs", "Push", "Pull", "Full Body"] as const;
const ROLE_PRESETS = ["Primary", "Secondary", "Warm-Up"] as const;
const REST_CHIPS = ["30 seconds", "60 seconds", "90 seconds", "2 minutes", "2-3 min"] as const;
const TARGET_CHIPS = ["RIR 1", "RIR 2", "RIR 3", "RPE 7", "RPE 8"] as const;

const emptyExercise: Exercise = {
  name: "",
  focus: "Full Body",
  role: "Secondary",
  subcategory: "",
  equipment: "",
  notes: "",
  cues: "",
  intent: "",
  defaultRest: "",
  defaultIntensity: "",
  defaultTarget: "",
  videoUrl: "",
};

const fieldClass =
  "w-full rounded-xl border border-field-line bg-field-mist px-3.5 py-2.5 text-sm text-field-forest transition placeholder:text-field-stone focus:border-field-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-field-forest/15";

function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
  );
  return match?.[1] || null;
}

function hasDefaults(ex: Exercise): boolean {
  return Boolean(ex.cues || ex.intent || ex.defaultRest || ex.defaultIntensity || ex.defaultTarget);
}

export function TrainingLibraryEditor({
  initialReferences,
  initialExercises,
}: {
  initialReferences: Reference[];
  initialExercises: Exercise[];
}) {
  const [tab, setTab] = useState<"exercises" | "definitions">("exercises");
  const [references, setReferences] = useState<Reference[]>(initialReferences);
  const [exercises, setExercises] = useState<Exercise[]>(initialExercises);
  const [selectedIndex, setSelectedIndex] = useState<number>(initialExercises.length ? 0 : -1);
  const [search, setSearch] = useState("");
  const [focusFilter, setFocusFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"all" | "video" | "defaults" | "missing_defaults">("all");
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [playEmbed, setPlayEmbed] = useState(false);
  const [editingRefIndex, setEditingRefIndex] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "warn" | "err"; text: string } | null>(null);

  const intensityRefs = useMemo(
    () => references.filter((r) => r.type === "INTENSITY"),
    [references],
  );
  const sessionFocusRefs = useMemo(
    () => references.filter((r) => r.type === "SESSION_FOCUS"),
    [references],
  );

  const focusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: exercises.length };
    for (const ex of exercises) {
      const key = ex.focus || "Other";
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [exercises]);

  const filteredExercises = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises
      .map((exercise, index) => ({ exercise, index }))
      .filter(({ exercise }) => {
        if (focusFilter !== "ALL" && exercise.focus !== focusFilter) return false;
        if (statusFilter === "video" && !exercise.videoUrl) return false;
        if (statusFilter === "defaults" && !hasDefaults(exercise)) return false;
        if (statusFilter === "missing_defaults" && hasDefaults(exercise)) return false;
        if (!q) return true;
        return (
          exercise.name.toLowerCase().includes(q) ||
          exercise.focus.toLowerCase().includes(q) ||
          exercise.role.toLowerCase().includes(q) ||
          exercise.subcategory.toLowerCase().includes(q) ||
          exercise.equipment.toLowerCase().includes(q) ||
          exercise.notes.toLowerCase().includes(q) ||
          exercise.cues.toLowerCase().includes(q)
        );
      });
  }, [exercises, focusFilter, statusFilter, search]);

  const activeExercise = selectedIndex >= 0 && selectedIndex < exercises.length ? exercises[selectedIndex] : null;
  const activeFilteredPos = filteredExercises.findIndex((item) => item.index === selectedIndex);
  const activeYtId = extractYouTubeId(activeExercise?.videoUrl);
  const activeIntensityInfo = intensityRefs.find(
    (r) => r.name.toLowerCase() === (activeExercise?.defaultIntensity || "").toLowerCase(),
  );

  function selectExercise(index: number) {
    setSelectedIndex(index);
    setPlayEmbed(false);
  }

  function updateExercise(index: number, patch: Partial<Exercise>) {
    setExercises((current) =>
      current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
    setDirty(true);
  }

  function addExercise() {
    setExercises((current) => [{ ...emptyExercise }, ...current]);
    setSelectedIndex(0);
    setFocusFilter("ALL");
    setStatusFilter("all");
    setSearch("");
    setPlayEmbed(false);
    setDirty(true);
  }

  function removeExercise(index: number) {
    const target = exercises[index];
    if (target?.name && !window.confirm(`Remove "${target.name}" from the library?`)) return;
    setExercises((current) => current.filter((_, idx) => idx !== index));
    setSelectedIndex((cur) => {
      if (exercises.length <= 1) return -1;
      if (cur >= exercises.length - 1) return exercises.length - 2;
      return Math.max(0, cur);
    });
    setDirty(true);
  }

  function updateReference(index: number, patch: Partial<Reference>) {
    setReferences((current) =>
      current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
    setDirty(true);
  }

  function addReference(type: Reference["type"]) {
    const nextIndex = references.length;
    setReferences((current) => [...current, { type, name: "", intent: "", purpose: "" }]);
    setEditingRefIndex(nextIndex);
    setDirty(true);
  }

  function removeReference(index: number) {
    setReferences((current) => current.filter((_, idx) => idx !== index));
    if (editingRefIndex === index) setEditingRefIndex(null);
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    setStatusMsg(null);
    const response = await fetch("/api/training-library", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ references, exercises, pushToCopy: true }),
    });
    const result = (await response.json()) as {
      error?: string;
      sheetSync?: { synced: boolean; rowsWritten?: number; warning?: string };
    };
    setSaving(false);

    if (!response.ok) {
      setStatusMsg({ kind: "err", text: result.error || "Could not save training library." });
      return;
    }
    setDirty(false);
    if (result.sheetSync?.synced) {
      setStatusMsg({
        kind: "ok",
        text: `Saved and synced ${result.sheetSync.rowsWritten} exercises to Copy of DWC Template_v1.`,
      });
    } else if (result.sheetSync?.warning) {
      setStatusMsg({
        kind: "warn",
        text: `Saved to app. Copy sheet sync skipped: ${result.sheetSync.warning}`,
      });
    } else {
      setStatusMsg({ kind: "ok", text: "Training library saved." });
    }
  }

  const videoCount = useMemo(() => exercises.filter((e) => e.videoUrl).length, [exercises]);
  const defaultsCount = useMemo(() => exercises.filter(hasDefaults).length, [exercises]);

  return (
    <div className="space-y-5">
      {/* Top Workspace Bar: Clean Tabs + Save CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line pb-4">
        <div className="inline-flex rounded-xl border border-field-line bg-field-line p-1">
          <button
            type="button"
            onClick={() => setTab("exercises")}
            className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
              tab === "exercises"
                ? "bg-white text-field-forest shadow-xs"
                : "text-field-support-ink hover:text-field-forest"
            }`}
          >
            Exercises
            <span className="ml-2 rounded-full bg-field-surface-muted px-2 py-0.5 text-xs font-black text-field-forest">
              {exercises.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("definitions")}
            className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
              tab === "definitions"
                ? "bg-white text-field-forest shadow-xs"
                : "text-field-support-ink hover:text-field-forest"
            }`}
          >
            Focus &amp; Intensity
            <span className="ml-2 rounded-full bg-field-line px-2 py-0.5 text-xs font-black text-[#3B3834]">
              {references.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {dirty && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECE0] px-3 py-1 text-xs font-bold text-[#785723]">
              <span className="size-2 rounded-full bg-[#9C7B42]" />
              Unsaved changes
            </span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className={`rounded-xl px-5 py-2.5 text-sm font-black transition disabled:opacity-50 ${
              dirty
                ? "bg-field-forest text-white shadow-sm hover:bg-field-forest"
                : "bg-field-forest text-white hover:bg-field-forest-raised"
            }`}
          >
            {saving ? "Saving & syncing…" : "Save & Sync to Copy"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.kind === "err" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${
            statusMsg.kind === "ok"
              ? "border-field-stone bg-field-surface-muted text-field-forest"
              : statusMsg.kind === "warn"
                ? "border-[#DFD1B7] bg-[#F6F1E7] text-[#785723]"
                : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-xs font-bold opacity-60 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB 1: MASTER-DETAIL EXERCISE STUDIO
         ===================================================================== */}
      {tab === "exercises" && (
        <div className="space-y-4">
          {/* Compact Search & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-field-line bg-white p-3.5 shadow-xs">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-field-muted"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(60);
                }}
                placeholder={`Search ${exercises.length} exercises…`}
                className="w-full rounded-xl border border-field-line bg-field-mist py-2 pl-10 pr-3.5 text-sm text-field-forest placeholder:text-field-muted focus:border-field-forest focus:bg-white focus:outline-none"
              />
            </div>

            {/* Focus Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", ...FOCUS_PRESETS] as const).map((focus) => (
                <button
                  key={focus}
                  type="button"
                  onClick={() => {
                    setFocusFilter(focus);
                    setVisibleLimit(60);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    focusFilter === focus
                      ? "bg-field-forest text-white"
                      : "bg-field-surface-muted text-field-support-ink hover:bg-field-line"
                  }`}
                >
                  {focus === "ALL" ? "All" : focus}
                  <span className="ml-1.5 opacity-65">{focusCounts[focus] || 0}</span>
                </button>
              ))}
            </div>

            {/* Status Filter + New Exercise */}
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by completeness"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as typeof statusFilter);
                  setVisibleLimit(60);
                }}
                className="rounded-xl border border-field-line bg-white px-3 py-2 text-xs font-bold text-[#3B3834]"
              >
                <option value="all">Any status</option>
                <option value="video">Has video ({videoCount})</option>
                <option value="defaults">Has defaults ({defaultsCount})</option>
                <option value="missing_defaults">Needs defaults ({exercises.length - defaultsCount})</option>
              </select>

              <button
                type="button"
                onClick={addExercise}
                className="inline-flex items-center gap-1.5 rounded-xl bg-field-forest px-3.5 py-2 text-xs font-black text-white shadow-xs transition hover:bg-field-forest"
              >
                <span>+ New exercise</span>
              </button>
            </div>
          </div>

          {/* Split Workspace: Left Visual Catalog + Right Inspector */}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
            {/* Left Catalog List */}
            <aside className="overflow-hidden rounded-2xl border border-field-line bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-field-line bg-field-mist px-4 py-2.5 text-xs font-bold text-field-muted">
                <span>
                  Showing {Math.min(visibleLimit, filteredExercises.length)} of {filteredExercises.length}
                </span>
                <span>{videoCount} videos · {defaultsCount} defaults</span>
              </div>

              <div className="max-h-[calc(100vh-270px)] min-h-[420px] divide-y divide-[#E7E4DC] overflow-y-auto">
                {filteredExercises.slice(0, visibleLimit).map(({ exercise, index }) => {
                  const selected = index === selectedIndex;
                  const ytId = extractYouTubeId(exercise.videoUrl);
                  const readyDefaults = hasDefaults(exercise);

                  return (
                    <button
                      key={`${index}-${exercise.name}`}
                      type="button"
                      onClick={() => selectExercise(index)}
                      className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition ${
                        selected
                          ? "bg-field-surface-muted ring-1 ring-inset ring-field-stone"
                          : "hover:bg-field-mist"
                      }`}
                    >
                      {/* Thumbnail */}
                      <span className="relative h-10 w-14 shrink-0 overflow-hidden rounded-lg bg-field-forest">
                        {ytId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`https://img.youtube.com/vi/${ytId}/default.jpg`}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover opacity-90"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-[10px] font-bold text-white/40">
                            No vid
                          </span>
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <strong className="block truncate text-sm font-bold text-field-forest">
                          {exercise.name || "Untitled exercise"}
                        </strong>
                        <span className="mt-0.5 block truncate text-xs text-field-muted">
                          {exercise.focus} · {exercise.role}
                          {exercise.subcategory ? ` · ${exercise.subcategory}` : ""}
                        </span>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {readyDefaults ? (
                          <span className="rounded-full bg-field-surface-muted px-2 py-0.5 text-[10px] font-black text-field-forest">
                            Defaults
                          </span>
                        ) : (
                          <span className="size-2 rounded-full bg-field-line" title="No defaults set yet" />
                        )}
                      </div>
                    </button>
                  );
                })}

                {filteredExercises.length > visibleLimit && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 80)}
                      className="rounded-xl border border-field-stone bg-white px-4 py-2 text-xs font-bold text-field-forest-raised hover:bg-field-mist"
                    >
                      Load more ({filteredExercises.length - visibleLimit} remaining)
                    </button>
                  </div>
                )}

                {filteredExercises.length === 0 && (
                  <div className="p-8 text-center text-sm text-field-muted">
                    No exercises match your filters.
                  </div>
                )}
              </div>
            </aside>

            {/* Right Exercise Inspector Studio */}
            <section className="rounded-2xl border border-field-line bg-white p-6 shadow-xs lg:sticky lg:top-6">
              {activeExercise ? (
                <div className="space-y-6">
                  {/* Inspector Header with Step-Through Arrows */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-field-line pb-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-field-surface-muted px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-field-forest">
                          {activeExercise.focus || "Unassigned"}
                        </span>
                        <span className="rounded-full bg-field-surface-muted px-2.5 py-0.5 text-[11px] font-bold text-field-support-ink">
                          {activeExercise.role}
                        </span>
                        {activeExercise.videoUrl && (
                          <a
                            href={activeExercise.videoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-field-forest hover:underline"
                          >
                            Open video ↗
                          </a>
                        )}
                      </div>
                      <input
                        aria-label="Exercise name"
                        value={activeExercise.name}
                        onChange={(e) => updateExercise(selectedIndex, { name: e.target.value })}
                        placeholder="Exercise name"
                        className="mt-2 w-full border-0 bg-transparent p-0 text-2xl font-black tracking-tight text-field-forest placeholder:text-field-stone focus:outline-none focus:ring-0"
                      />
                    </div>

                    {/* Rapid Prev / Next Exercise Stepper */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={activeFilteredPos <= 0}
                        onClick={() => {
                          const prev = filteredExercises[activeFilteredPos - 1];
                          if (prev) selectExercise(prev.index);
                        }}
                        className="rounded-lg border border-field-line px-2.5 py-1.5 text-xs font-bold text-[#3B3834] hover:bg-field-mist disabled:opacity-35"
                      >
                        ← Prev
                      </button>
                      <button
                        type="button"
                        disabled={activeFilteredPos < 0 || activeFilteredPos >= filteredExercises.length - 1}
                        onClick={() => {
                          const next = filteredExercises[activeFilteredPos + 1];
                          if (next) selectExercise(next.index);
                        }}
                        className="rounded-lg border border-field-line px-2.5 py-1.5 text-xs font-bold text-[#3B3834] hover:bg-field-mist disabled:opacity-35"
                      >
                        Next →
                      </button>
                    </div>
                  </div>

                  {/* Video Preview + Classification Grid */}
                  <div className="grid gap-5 xl:grid-cols-[240px_1fr]">
                    {/* Compact 16:9 Live Video Preview */}
                    <div className="overflow-hidden rounded-2xl border border-field-line bg-field-forest">
                      {activeYtId ? (
                        playEmbed ? (
                          <iframe
                            src={`https://www.youtube-nocookie.com/embed/${activeYtId}?autoplay=1&rel=0`}
                            title={activeExercise.name}
                            className="aspect-video w-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPlayEmbed(true)}
                            className="group relative block aspect-video w-full"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`https://img.youtube.com/vi/${activeYtId}/mqdefault.jpg`}
                              alt={activeExercise.name}
                              className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100"
                            />
                            <span className="absolute inset-0 grid place-items-center bg-black/20">
                              <span className="grid size-11 place-items-center rounded-full bg-white/95 text-field-forest shadow-md transition group-hover:scale-105">
                                <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-5">
                                  <path d="M8 5.14v14l11-7-11-7z" />
                                </svg>
                              </span>
                            </span>
                          </button>
                        )
                      ) : (
                        <div className="flex aspect-video flex-col items-center justify-center p-4 text-center text-white/60">
                          <span className="text-xs font-bold">No demo video linked</span>
                          <span className="mt-1 text-[11px] text-white/40">Paste a YouTube URL to preview</span>
                        </div>
                      )}
                    </div>

                    {/* Taxonomy & Video URL Inputs */}
                    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Focus
                        <select
                          value={FOCUS_PRESETS.includes(activeExercise.focus as typeof FOCUS_PRESETS[number]) ? activeExercise.focus : "__custom"}
                          onChange={(e) => {
                            if (e.target.value !== "__custom") updateExercise(selectedIndex, { focus: e.target.value });
                          }}
                          className={fieldClass}
                        >
                          {FOCUS_PRESETS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                          {!FOCUS_PRESETS.includes(activeExercise.focus as typeof FOCUS_PRESETS[number]) && (
                            <option value="__custom">{activeExercise.focus || "Custom"}</option>
                          )}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Role
                        <select
                          value={ROLE_PRESETS.includes(activeExercise.role as typeof ROLE_PRESETS[number]) ? activeExercise.role : "__custom"}
                          onChange={(e) => {
                            if (e.target.value !== "__custom") updateExercise(selectedIndex, { role: e.target.value });
                          }}
                          className={fieldClass}
                        >
                          {ROLE_PRESETS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                          {!ROLE_PRESETS.includes(activeExercise.role as typeof ROLE_PRESETS[number]) && (
                            <option value="__custom">{activeExercise.role || "Custom"}</option>
                          )}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Subcategory
                        <input
                          value={activeExercise.subcategory}
                          onChange={(e) => updateExercise(selectedIndex, { subcategory: e.target.value })}
                          placeholder="e.g. Squat, Hinge, Core"
                          className={fieldClass}
                        />
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Equipment
                        <input
                          value={activeExercise.equipment}
                          onChange={(e) => updateExercise(selectedIndex, { equipment: e.target.value })}
                          placeholder="e.g. Barbell, Cable, Bodyweight"
                          className={fieldClass}
                        />
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink sm:col-span-2 lg:col-span-4">
                        Demo video URL
                        <input
                          value={activeExercise.videoUrl}
                          onChange={(e) => {
                            updateExercise(selectedIndex, { videoUrl: e.target.value });
                            setPlayEmbed(false);
                          }}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className={fieldClass}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Programming Defaults Card */}
                  <div className="space-y-4 rounded-2xl border border-field-line bg-field-mist p-5">
                    <div>
                      <h3 className="text-sm font-black text-field-forest">Programming defaults</h3>
                      <p className="text-xs text-field-muted">
                        Auto-populated whenever this movement is picked in a workout program.
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      {/* Intensity Select (from org reference!) */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-field-support-ink">Default intensity</label>
                        <select
                          value={activeExercise.defaultIntensity}
                          onChange={(e) => updateExercise(selectedIndex, { defaultIntensity: e.target.value })}
                          className={fieldClass}
                        >
                          <option value="">None</option>
                          {intensityRefs.map((ref) => (
                            <option key={ref.name} value={ref.name}>{ref.name}</option>
                          ))}
                          {activeExercise.defaultIntensity &&
                            !intensityRefs.some((r) => r.name === activeExercise.defaultIntensity) && (
                              <option value={activeExercise.defaultIntensity}>{activeExercise.defaultIntensity}</option>
                            )}
                        </select>
                        {activeIntensityInfo?.purpose && (
                          <p className="text-[11px] text-field-forest">{activeIntensityInfo.purpose}</p>
                        )}
                      </div>

                      {/* Rest with quick chips */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-field-support-ink">Default rest</label>
                        <input
                          value={activeExercise.defaultRest}
                          onChange={(e) => updateExercise(selectedIndex, { defaultRest: e.target.value })}
                          placeholder="60 seconds"
                          className={fieldClass}
                        />
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {REST_CHIPS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => updateExercise(selectedIndex, { defaultRest: chip })}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                                activeExercise.defaultRest.toLowerCase() === chip.toLowerCase()
                                  ? "bg-field-forest text-white"
                                  : "bg-white text-field-support-ink ring-1 ring-field-line hover:bg-field-surface-muted"
                              }`}
                            >
                              {chip.replace(" seconds", "s").replace(" minutes", "m")}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Target with quick chips */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-field-support-ink">Default target</label>
                        <input
                          value={activeExercise.defaultTarget}
                          onChange={(e) => updateExercise(selectedIndex, { defaultTarget: e.target.value })}
                          placeholder="RIR 2 / RPE 7"
                          className={fieldClass}
                        />
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {TARGET_CHIPS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => updateExercise(selectedIndex, { defaultTarget: chip })}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                                activeExercise.defaultTarget.toLowerCase() === chip.toLowerCase()
                                  ? "bg-field-forest text-white"
                                  : "bg-white text-field-support-ink ring-1 ring-field-line hover:bg-field-surface-muted"
                              }`}
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Execution cues
                        <textarea
                          rows={4}
                          value={activeExercise.cues}
                          onChange={(e) => updateExercise(selectedIndex, { cues: e.target.value })}
                          placeholder="Setup, tempo, stance, breathing, or movement cues shown to athletes…"
                          className={`${fieldClass} resize-y leading-relaxed`}
                        />
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                        Coaching intent
                        <textarea
                          rows={4}
                          value={activeExercise.intent}
                          onChange={(e) => updateExercise(selectedIndex, { intent: e.target.value })}
                          placeholder="Why this movement is programmed and what the athlete should feel…"
                          className={`${fieldClass} resize-y leading-relaxed`}
                        />
                      </label>
                    </div>

                    <label className="grid gap-1.5 text-xs font-bold text-field-support-ink">
                      Sheet / coach notes
                      <textarea
                        rows={2}
                        value={activeExercise.notes}
                        onChange={(e) => updateExercise(selectedIndex, { notes: e.target.value })}
                        placeholder="Optional reference notes synced with the Exercise Notes column…"
                        className={`${fieldClass} resize-y`}
                      />
                    </label>
                  </div>

                  {/* Subtle Footer */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => removeExercise(selectedIndex)}
                      className="text-xs font-bold text-[#993932] hover:underline"
                    >
                      Delete exercise
                    </button>
                    <span className="text-xs text-field-muted">
                      Changes sync to Copy of DWC Template_v1 on save.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center text-sm text-field-muted">
                  Select an exercise on the left to inspect or edit its defaults, or add a new exercise.
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: CLEAN FOCUS & INTENSITY DEFINITIONS (No Cramped Scrollbars!)
         ===================================================================== */}
      {tab === "definitions" && (
        <div className="grid gap-6 xl:grid-cols-2">
          {(
            [
              {
                type: "SESSION_FOCUS" as const,
                title: "Session Focuses",
                subtitle: "Day-level intent shown in the athlete's weekly training plan.",
                items: sessionFocusRefs,
              },
              {
                type: "INTENSITY" as const,
                title: "Intensity Scale",
                subtitle: "Movement-level effort tags selectable on every exercise.",
                items: intensityRefs,
              },
            ] as const
          ).map((group) => (
            <section
              key={group.type}
              className="overflow-hidden rounded-2xl border border-field-line bg-white shadow-xs"
            >
              <div className="flex items-center justify-between gap-3 border-b border-field-line bg-field-mist px-5 py-4">
                <div>
                  <h2 className="text-base font-black text-field-forest">{group.title}</h2>
                  <p className="text-xs text-field-muted">{group.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => addReference(group.type)}
                  className="rounded-lg border border-field-stone bg-white px-3 py-1.5 text-xs font-bold text-field-forest-raised hover:bg-field-surface-muted"
                >
                  + Add
                </button>
              </div>

              <div className="divide-y divide-[#E7E4DC]">
                {references.map((entry, index) => {
                  if (entry.type !== group.type) return null;
                  const isEditing = editingRefIndex === index || !entry.name;

                  if (!isEditing) {
                    return (
                      <div
                        key={`${group.type}-${index}`}
                        className="group flex items-start justify-between gap-4 px-5 py-4 transition hover:bg-field-mist"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-field-surface-muted px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-field-forest">
                              {entry.name}
                            </span>
                            {entry.purpose && (
                              <span className="text-xs font-bold text-field-support-ink">{entry.purpose}</span>
                            )}
                          </div>
                          <p className="mt-2 text-sm leading-relaxed text-field-support-ink">{entry.intent}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingRefIndex(index)}
                          className="shrink-0 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-bold text-field-forest transition group-hover:border-field-line group-hover:bg-white"
                        >
                          Edit
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div key={`${group.type}-${index}`} className="space-y-3 bg-field-mist p-5">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-xs font-bold text-field-support-ink">
                          Name
                          <input
                            value={entry.name}
                            onChange={(e) => updateReference(index, { name: e.target.value })}
                            placeholder="e.g. Build"
                            className={fieldClass}
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-bold text-field-support-ink">
                          Purpose (populated in programs)
                          <input
                            value={entry.purpose}
                            onChange={(e) => updateReference(index, { purpose: e.target.value })}
                            placeholder="e.g. Training Performance"
                            className={fieldClass}
                          />
                        </label>
                      </div>
                      <label className="grid gap-1 text-xs font-bold text-field-support-ink">
                        Definition / intent
                        <textarea
                          rows={3}
                          value={entry.intent}
                          onChange={(e) => updateReference(index, { intent: e.target.value })}
                          placeholder="Clear coaching explanation for athletes…"
                          className={`${fieldClass} resize-y`}
                        />
                      </label>
                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => removeReference(index)}
                          className="text-xs font-bold text-[#993932] hover:underline"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRefIndex(null)}
                          className="rounded-lg bg-field-forest px-3.5 py-1.5 text-xs font-bold text-white"
                        >
                          Done editing
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
