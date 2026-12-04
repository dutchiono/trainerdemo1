"use client";

import type { ClientExercise } from "@/lib/client-experience";

export function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function extractVimeoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return match?.[1] || null;
}

function isDirectVideo(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
}

export function ExerciseVideoThumb({
  exercise,
  onOpen,
  size = "md",
}: {
  exercise: ClientExercise;
  onOpen: () => void;
  size?: "sm" | "md";
}) {
  const ytId = extractYouTubeId(exercise.videoUrl);
  const dims = size === "sm" ? "h-14 w-16" : "h-16 w-20";

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`View demo and cues for ${exercise.movement}`}
      className={`group relative ${dims} shrink-0 overflow-hidden rounded-xl border border-[var(--c-border)] bg-gradient-to-br from-[#33312D] to-[#3D3B36] shadow-sm transition hover:scale-[1.02]`}
    >
      {ytId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`}
          alt={exercise.movement}
          className="h-full w-full object-cover opacity-85 transition group-hover:opacity-100"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center">
          <span className="text-[9px] font-black uppercase tracking-widest text-[#EEF0EA]/60">
            {exercise.intensity || "DEMO"}
          </span>
        </div>
      )}
      <span className="absolute inset-0 grid place-items-center bg-black/20">
        <span className="grid size-8 place-items-center rounded-full bg-white/95 text-[#2A2926] shadow-md transition group-hover:scale-105">
          <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-3.5">
            <path d="M8 5.14v14l11-7-11-7z" />
          </svg>
        </span>
      </span>
    </button>
  );
}

export function ExerciseVideoModal({
  exercise,
  onClose,
}: {
  exercise: ClientExercise | null;
  onClose: () => void;
}) {
  if (!exercise) return null;

  const ytId = extractYouTubeId(exercise.videoUrl);
  const vimeoId = extractVimeoId(exercise.videoUrl);
  const direct = isDirectVideo(exercise.videoUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={exercise.movement}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 text-[var(--c-ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            {exercise.intensity && (
              <span className="inline-block rounded-full bg-[var(--c-accent-soft)] px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-[var(--c-accent-text)]">
                {exercise.intensity}
                {exercise.intensityDescription ? ` · ${exercise.intensityDescription}` : ""}
              </span>
            )}
            <h2 className="mt-1.5 text-xl font-black">{exercise.movement}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close exercise details"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--c-surface-muted)] text-[var(--c-ink)]"
          >
            ✕
          </button>
        </div>

        {/* Video Stage or Scaffold */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--c-border)] bg-[#2A2926]">
          {ytId ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
              title={exercise.movement}
              className="aspect-video w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : vimeoId ? (
            <iframe
              src={`https://player.vimeo.com/video/${vimeoId}`}
              title={exercise.movement}
              className="aspect-video w-full"
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : direct && exercise.videoUrl ? (
            <video src={exercise.videoUrl} controls playsInline className="aspect-video w-full bg-black" />
          ) : exercise.videoUrl ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 p-6 text-center text-white">
              <p className="text-sm text-white/80">External movement demonstration linked</p>
              <a
                href={exercise.videoUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-[#EEF0EA] px-5 py-2.5 text-sm font-black text-[#2A2926]"
              >
                Open demo video ↗
              </a>
            </div>
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center bg-gradient-to-br from-[#2A2926] to-[#33312D] p-6 text-center text-white">
              <span className="grid size-14 place-items-center rounded-full border border-[#EEF0EA]/30 bg-[#EEF0EA]/15 text-[#EEF0EA]">
                <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-6">
                  <path d="M8 5.14v14l11-7-11-7z" />
                </svg>
              </span>
              <p className="mt-3 text-sm font-bold text-white">Demo video slot ready</p>
              <p className="mt-1 max-w-xs text-xs text-white/65">
                Once your coach links a movement video in the Exercise Library, it will play right here.
              </p>
            </div>
          )}
        </div>

        {/* Prescription Pills */}
        <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
          {exercise.sets && (
            <span className="rounded-xl bg-[var(--c-surface-muted)] px-3 py-1.5">
              Sets: {exercise.sets}
            </span>
          )}
          {exercise.reps && (
            <span className="rounded-xl bg-[var(--c-surface-muted)] px-3 py-1.5">
              Reps: {exercise.reps}
            </span>
          )}
          {exercise.target && (
            <span className="rounded-xl bg-[var(--c-surface-muted)] px-3 py-1.5">
              Target: {exercise.target}
            </span>
          )}
          {exercise.rest && (
            <span className="rounded-xl bg-[var(--c-surface-muted)] px-3 py-1.5">
              Rest: {exercise.rest}
            </span>
          )}
        </div>

        {/* Coach Cues & Intent */}
        <div className="mt-4 space-y-3">
          {exercise.cues && (
            <div className="rounded-2xl bg-[var(--c-surface-muted)] p-3.5 text-sm">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
                Execution Cues
              </p>
              <p className="mt-1 leading-relaxed text-[var(--c-ink)]">{exercise.cues}</p>
            </div>
          )}
          {exercise.intent && (
            <div className="rounded-2xl bg-[var(--c-surface-muted)] p-3.5 text-sm">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
                Coaching Intent
              </p>
              <p className="mt-1 leading-relaxed text-[var(--c-ink)]">{exercise.intent}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
