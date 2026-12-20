import { routineRepeat } from "./routine-schedule";

const kinds = ["NUTRITION", "HABIT"] as const;
type RoutineKind = typeof kinds[number];
type Item = { id: string; title: string; target: string | null; instructions: string | null };
type Routine<T> = { id: string; name: string; dayOffset: number; items: T[] };
type LegacyItem = Item & { type: string };
type LegacyRoutine = Routine<LegacyItem> & { notes?: string | null };
type AssignedRoutine = Routine<Item & { active?: boolean }> & { active: boolean; type: string };

export function resolveAssignedRoutines(
  assigned: AssignedRoutine[],
  legacy: Record<RoutineKind, LegacyRoutine[]>,
): Routine<LegacyItem>[] {
  // Even an empty or removed assigned day establishes that this kind was
  // materialized. The frozen source is only for kinds with no assigned rows.
  const materialized = new Set(assigned.map((day) => day.type));
  const active = assigned.filter((day) => day.active).map(({ id, name, dayOffset, items, type }) => ({
    id, name, dayOffset,
    items: items.filter((item) => item.active !== false).map(({ id, title, target, instructions }) => ({ id, title, target, instructions, type })),
  }));
  return [
    ...active,
    ...kinds.flatMap((kind) => materialized.has(kind) ? [] : legacy[kind]
      .filter((day) => !routineRepeat(day.notes))
      .map(({ id, name, dayOffset, items }) => ({ id, name, dayOffset, items: items.filter((item) => item.type === kind) }))),
  ].filter((day) => day.items.length > 0);
}
