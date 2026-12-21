export type HabitPattern = { days: number[]; target: string | null; instructions: string | null };
type Item = { title: string; target: string | null; instructions: string | null };
type HabitOccurrence = Item & { week: number; day: number; today: boolean; date: string };
export type HabitScheduleGroup = {
  key: string; title: string; target: string | null; nextDate: string | null;
  blocks: { from: number; to: number; patterns: HabitPattern[] }[];
};

export function groupHabitSchedule(occurrences: HabitOccurrence[], today: string): HabitScheduleGroup[] {
  const byTitle = new Map<string, HabitOccurrence[]>();
  for (const item of occurrences) {
    const key = item.title.trim().toLowerCase().replace(/\s+/g, " ");
    const list = byTitle.get(key) ?? [];
    list.push(item);
    byTitle.set(key, list);
  }

  return [...byTitle].map(([key, raw]) => {
    const items = [...raw].sort((a, b) => a.week - b.week || a.day - b.day);
    const due = items.find((item) => item.today);
    const next = items.filter((item) => item.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
    const primary = due ?? next ?? items[items.length - 1];
    const weeks = new Map<number, Map<string, HabitPattern>>();
    for (const { week, day, target, instructions } of items) {
      const patterns = weeks.get(week) ?? new Map<string, HabitPattern>();
      const signature = JSON.stringify([target, instructions]);
      const pattern = patterns.get(signature) ?? { days: [], target, instructions };
      if (!pattern.days.includes(day)) pattern.days.push(day);
      patterns.set(signature, pattern);
      weeks.set(week, patterns);
    }
    const blocks: HabitScheduleGroup["blocks"] = [];
    let previous = "";
    for (const [week, weekPatterns] of weeks) {
      const patterns = [...weekPatterns.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, value]) => value);
      const signature = JSON.stringify(patterns);
      const last = blocks[blocks.length - 1];
      if (last && last.to + 1 === week && signature === previous) last.to = week;
      else blocks.push({ from: week, to: week, patterns });
      previous = signature;
    }
    return { key, title: primary.title, target: primary.target, nextDate: due ? null : next?.date ?? null, blocks };
  });
}

export function habitDaysLabel(days: number[]) {
  if (days.length === 7) return "Daily";
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return days.map((day) => names[day - 1]).join(", ");
}
