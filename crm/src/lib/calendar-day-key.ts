export function isoDayOfWeek(dateKey: string) {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day; // 1 = Mon .. 7 = Sun
}

export function mondayOfWeek(dateKey: string) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const diff = isoDayOfWeek(dateKey) - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
