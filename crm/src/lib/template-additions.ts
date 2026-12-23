import { materializeRoutineSchedule } from "@/lib/routine-schedule";

import { assignmentRoutineDate } from "@/lib/calendar-day-key";

export type AdditionKind = "HABIT" | "NUTRITION";
type Item = { id: string; type: string; title: string; target: string | null; instructions: string | null; mediaUrl: string | null; sortOrder: number };
type Rule = { id: string; name: string; dayOffset: number; notes: string | null; items: Item[] };
export type Addition = Item & { type: AdditionKind; dayOffset: number; date: string; sourceRoutineId: string; routineName: string };
export type SkipReason = "alreadyAssigned" | "existingTarget" | "protectedDate" | "outsideProgram" | "legacyAssignment" | "changedSchedule";
const titleKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");

export function planTemplateAdditions(input: {
  templates: { type: AdditionKind; rules: Rule[]; durationWeeks: number; endsOn?: string }[];
  onlyItemId?: string;
  fromDate: string;
  monday: string;
  weekStartsSunday?: boolean;
  startsOn: string;
  endsOn: string;
  knownItemIds: Set<string>;
  occupied: { type: AdditionKind; dayOffset: number; title: string }[];
  protectedDates: Set<string>;
  wholeDayMoves: Map<number, string>;
  sourceDayVetoes: Set<string>;
}) {
  const additions: Addition[] = [];
  const skips = new Map<SkipReason, number>();
  const skip = (reason: SkipReason) => skips.set(reason, (skips.get(reason) ?? 0) + 1);
  const effectiveDate = (dayOffset: number) => input.wholeDayMoves.get(dayOffset) ?? assignmentRoutineDate(input.monday, dayOffset, input.weekStartsSunday);
  const reserved = new Set(input.occupied.flatMap(({ type, dayOffset, title }) => [
    JSON.stringify([type, effectiveDate(dayOffset), titleKey(title)]),
    JSON.stringify([type, assignmentRoutineDate(input.monday, dayOffset, input.weekStartsSunday), titleKey(title)]),
  ]));
  for (const { type, rules, durationWeeks, endsOn = input.endsOn } of input.templates) {
    for (const { routine, dayOffset, items } of materializeRoutineSchedule(rules.map((rule) => ({
      ...rule, items: rule.items.filter((item) => item.type === type),
    })), durationWeeks)) {
      for (const item of items) {
        if (input.onlyItemId && item.id !== input.onlyItemId) continue;
        if (input.knownItemIds.has(item.id)) { skip("alreadyAssigned"); continue; }
        if (!Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset >= durationWeeks * 7) { skip("outsideProgram"); continue; }
        const date = effectiveDate(dayOffset);
        const originalDate = assignmentRoutineDate(input.monday, dayOffset, input.weekStartsSunday);
        if (date < input.startsOn || date > endsOn || originalDate < input.startsOn || originalDate > endsOn) { skip("outsideProgram"); continue; }
        if (date < input.fromDate || originalDate < input.fromDate || input.protectedDates.has(date) || input.protectedDates.has(originalDate)) { skip("protectedDate"); continue; }
        // Do not introduce an item on a moved source day: its display date can
        // also depend on the selected workout track. This lane is additions only.
        if (input.wholeDayMoves.has(dayOffset) || input.sourceDayVetoes.has(JSON.stringify([type, routine.id, dayOffset]))) { skip("changedSchedule"); continue; }
        const key = JSON.stringify([type, date, titleKey(item.title)]);
        if (reserved.has(key)) { skip("existingTarget"); continue; }
        reserved.add(key);
        additions.push({ ...item, type, sourceRoutineId: routine.id, routineName: routine.name, dayOffset, date });
      }
    }
  }
  return {
    additions: additions.sort((a, b) => a.dayOffset - b.dayOffset || a.type.localeCompare(b.type) || a.id.localeCompare(b.id)),
    skips: [...skips].sort(([a], [b]) => a.localeCompare(b)).map(([reason, count]) => ({ reason, count })),
  };
}

export function summarizeTemplateAdditions(additions: Addition[]) {
  const groups = new Map<string, { title: string; target: string | null; type: AdditionKind; dates: string[] }>();
  for (const { id, title, target, type, date } of additions) {
    const item = groups.get(id) ?? { title, target, type, dates: [] };
    item.dates.push(date);
    groups.set(id, item);
  }
  return [...groups.values()].map(item=>({...item,dates:item.dates.sort()}));
}
