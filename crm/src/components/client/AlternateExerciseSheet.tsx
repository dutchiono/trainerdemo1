"use client";

import { useMemo, useState } from "react";
import { extractYouTubeId } from "@/components/client/ExerciseVideoModal";

export type LibraryOption = {
  id: string;
  name: string;
  focus: string;
  role: string;
  subcategory: string | null;
  videoUrl: string | null;
};

function scoreRelevance(currentMovement: string, currentMeta: LibraryOption | undefined, candidate: LibraryOption) {
  let score = 0;
  const words = currentMovement
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const candLower = candidate.name.toLowerCase();

  for (const w of words) {
    if (candLower.includes(w)) score += 6;
  }
  if (currentMeta) {
    if (candidate.subcategory && candidate.subcategory === currentMeta.subcategory) score += 8;
    if (candidate.focus === currentMeta.focus) score += 4;
    if (candidate.role === currentMeta.role) score += 2;
  }
  return score;
}

export function AlternateExerciseSheet({
  open,
  originalMovement,
  activeMovement,
  library,
  onSelect,
  onReset,
  onClose,
}: {
  open: boolean;
  originalMovement: string;
  activeMovement: string;
  library: LibraryOption[];
  onSelect: (option: LibraryOption, reason: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("Preference");

  const currentMeta = useMemo(
    () => library.find((item) => item.name.toLowerCase() === originalMovement.toLowerCase()),
    [library, originalMovement],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = library.filter((item) => {
      if (item.name.toLowerCase() === activeMovement.toLowerCase()) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.focus.toLowerCase().includes(q) ||
        (item.subcategory || "").toLowerCase().includes(q)
      );
    });
    return [...base]
      .sort((a, b) => {
        const diff = scoreRelevance(originalMovement, currentMeta, b) - scoreRelevance(originalMovement, currentMeta, a);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      })
      .slice(0, 30);
  }, [library, query, activeMovement, originalMovement, currentMeta]);

  if (!open) return null;

  const isSwapped = activeMovement !== originalMovement;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose alternate exercise"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[var(--c-border)] px-5 pb-4 pt-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alternate exercise picker"
              className="grid size-9 place-items-center rounded-full text-[var(--c-ink)] hover:bg-[var(--c-surface-muted)]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            <h2 className="text-base font-black">Alternate exercise</h2>
            <span className="size-9" aria-hidden="true" />
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search exercise library…"
            className="mt-3 w-full rounded-xl border border-[var(--c-border)] bg-[var(--c-input-bg)] px-3.5 py-2.5 text-sm text-[var(--c-ink)] placeholder:text-[var(--c-muted)]"
          />

          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Reason for swap">
            {["Pain or injury", "Equipment", "Can't perform", "Preference"].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  reason === r
                    ? "bg-[var(--c-ink)] text-[var(--c-bg)]"
                    : "bg-[var(--c-surface-muted)] text-[var(--c-ink)]"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {isSwapped && (
            <button
              type="button"
              onClick={() => {
                onReset();
                onClose();
              }}
              className="mt-2.5 w-full rounded-xl bg-[var(--c-accent-soft)] px-3.5 py-2 text-left text-xs font-bold text-[var(--c-accent-text)]"
            >
              ↺ Restore prescribed: {originalMovement}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {filtered.length > 0 ? (
            <div className="space-y-2.5">
              {filtered.map((item) => {
                const ytId = extractYouTubeId(item.videoUrl);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item, reason);
                      onClose();
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl p-2 text-left transition hover:bg-[var(--c-surface-muted)]"
                  >
                    {ytId ? (
                      <span className="relative h-14 w-16 shrink-0 overflow-hidden rounded-xl bg-field-forest">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`}
                          alt={item.name}
                          className="h-full w-full object-cover opacity-90"
                        />
                        <span className="absolute inset-0 grid place-items-center bg-black/20">
                          <span className="grid size-6 place-items-center rounded-full bg-white/95 text-field-forest">
                            <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-3">
                              <path d="M8 5.14v14l11-7-11-7z" />
                            </svg>
                          </span>
                        </span>
                      </span>
                    ) : (
                      <span className="grid h-14 w-16 shrink-0 place-items-center rounded-xl bg-[var(--c-surface-muted)] text-[var(--c-muted)]">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="size-6">
                          <path d="M6.5 6.5 17.5 17.5" />
                          <path d="m21 21-1-1" />
                          <path d="m3 3 1 1" />
                          <path d="m18 22 4-4" />
                          <path d="m2 6 4-4" />
                          <path d="m3 10 7-7" />
                          <path d="m14 21 7-7" />
                        </svg>
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-bold text-[var(--c-ink)]">
                        {item.name}
                      </strong>
                      <span className="mt-0.5 block text-xs text-[var(--c-muted)]">
                        {[item.focus, item.subcategory || item.role].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-[var(--c-muted)]">
              No matching exercises in the library.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
