export type AssignmentSnapshotProgram = {
  id: string;
  name: string;
  durationWeeks: number | null;
  nutritionDefaults: unknown;
  routines: Array<{ id: string; name: string; dayOffset: number; notes?: string | null; items: Array<{ id: string; type: string; title: string; target: string | null; instructions: string | null }> }>;
  workoutRevisions: Array<{ id: string; phaseName: string; phaseOverview: string | null; phaseGoal: string | null; phaseStage: string; startWeek: number; endWeek: number; trackKey: string; importedAt: string | Date; templates: Array<{ id: string; name: string; dayLabel: string; scheduledDays: number[]; sessionFocus: string; bodyFocus: string | null; purpose: string | null; sortOrder: number; exercises: Array<{ id: string; movement: string; sets: string | null; reps: string | null; target: string | null; intensity: string | null; intensityDescription: string | null; rest: string | null; cues: string | null; intent: string | null; videoUrl: string | null; weekOverrides: unknown; sortOrder: number }> }> }>;
};

export type AssignmentTemplateSnapshot = { version: 1; weekStartsSunday?: boolean; workout: AssignmentSnapshotProgram | null; nutrition: AssignmentSnapshotProgram | null; habits: AssignmentSnapshotProgram | null };

export function parseAssignmentSnapshot(value: unknown): AssignmentTemplateSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<AssignmentTemplateSnapshot>;
  if (candidate.version !== 1) return null;
  return { version: 1, ...(candidate.weekStartsSunday === true ? { weekStartsSunday: true } : {}), workout: candidate.workout || null, nutrition: candidate.nutrition || null, habits: candidate.habits || null };
}
