export type PhaseRange = { trackKey: string; startWeek: number; endWeek: number };

export function programWeek(baseWeek: number, weekOffset: number, durationWeeks: number) {
  return Math.max(1, Math.min(durationWeeks, baseWeek + weekOffset));
}

export function selectPhaseForWeek<T extends PhaseRange>(phases: T[], trackKey: string, weekNumber: number): T | null {
  return phases.find((phase) => phase.trackKey === trackKey && weekNumber >= phase.startWeek && weekNumber <= phase.endWeek)
    || phases.find((phase) => phase.trackKey === "STANDARD" && weekNumber >= phase.startWeek && weekNumber <= phase.endWeek)
    || phases.find((phase) => weekNumber >= phase.startWeek && weekNumber <= phase.endWeek)
    || phases[0]
    || null;
}

export function resolveWeekOverride<T extends object>(raw: unknown, weekNumber: number): Partial<T> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const value = (raw as Record<string, unknown>)[String(weekNumber)];
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Partial<T>;
}
