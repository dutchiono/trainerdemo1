// Schedule metadata is versioned in the template-only notes column. Existing
// text notes and exact-day entries keep their original behavior and schema.
export type RoutineRepeat = "weekly" | "daily" | "weekly-daily";
const prefix = "trainer:routine-repeat:v1:";

export function routineRepeat(notes?: string | null): RoutineRepeat | null {
  const mode = notes?.startsWith(prefix) ? notes.slice(prefix.length) : null;
  return mode === "weekly" || mode === "daily" || mode === "weekly-daily" ? mode : null;
}

export function routineScheduleNotes(everyWeek: boolean, daily: boolean) {
  if (!everyWeek && !daily) return null;
  return prefix + (everyWeek ? (daily ? "weekly-daily" : "weekly") : "daily");
}

type Item = { title: string };
type TemplateRoutine<T extends Item> = {
  id: string;
  name: string;
  dayOffset: number;
  notes?: string | null;
  items: T[];
};

const itemKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");

// Resolve by item within a template, not by the card's display name. An
// exact-day entry keeps precedence; a daily rule for a single week takes
// precedence over a repeating week; newer start weeks replace older ones.
// Other items in the same recurring routine remain independently scheduled.
// Ordering to break same-start ties is oldest-created first at the call site.
export function materializeRoutineSchedule<T extends Item>(
  routines: TemplateRoutine<T>[],
  durationWeeks: number,
): Array<{ routine: TemplateRoutine<T>; dayOffset: number; items: T[] }> {
  const exact = routines.filter((routine) => !routineRepeat(routine.notes) && routine.items.length);
  const recurring = routines.flatMap((routine) => {
    const repeat = routineRepeat(routine.notes);
    return repeat && routine.items.length ? [{ routine, repeat }] : [];
  });
  const result = exact.map((routine) => ({ routine, dayOffset: routine.dayOffset, items: routine.items }));
  if (!recurring.length) return result;

  const exactTitles = new Map<number, Set<string>>();
  for (const routine of exact) {
    const titles = exactTitles.get(routine.dayOffset) ?? new Set<string>();
    for (const item of routine.items) titles.add(itemKey(item.title));
    exactTitles.set(routine.dayOffset, titles);
  }

  for (let dayOffset = 0; dayOffset < Math.min(260, Math.max(1, durationWeeks)) * 7; dayOffset++) {
    const week = Math.floor(dayOffset / 7);
    const day = dayOffset % 7;
    const winners = new Map<string, { routine: TemplateRoutine<T>; item: T; priority: number }>();
    for (const { routine, repeat } of recurring) {
      const startWeek = Math.floor(routine.dayOffset / 7);
      if (week < startWeek) continue;
      if (repeat === "daily" && week !== startWeek) continue;
      if (repeat === "weekly" && day !== routine.dayOffset % 7) continue;
      const priority = repeat === "daily" ? 1000 : startWeek * 2 + Number(repeat === "weekly");
      for (const item of routine.items) {
        const key = itemKey(item.title);
        if (exactTitles.get(dayOffset)?.has(key)) continue;
        if (priority >= (winners.get(key)?.priority ?? -1)) winners.set(key, { routine, item, priority });
      }
    }
    const selected = new Map<TemplateRoutine<T>, T[]>();
    for (const { routine, item } of winners.values()) {
      const items = selected.get(routine) ?? [];
      items.push(item);
      selected.set(routine, items);
    }
    for (const [routine, items] of selected) result.push({ routine, dayOffset, items });
  }
  return result.sort((a, b) => a.dayOffset - b.dayOffset);
}
