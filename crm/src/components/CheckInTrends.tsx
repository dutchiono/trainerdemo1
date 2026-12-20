export type CheckInTrendRecord = {
  id: string;
  weekOf: string;
  averageWeight: number | null;
  hungerLevel: number | null;
  waterOunces: number | null;
  sleepHours: number | null;
  painLevel: number | null;
};

function TrendCard({ title, unit, records, value }: { title: string; unit: string; records: CheckInTrendRecord[]; value: (record: CheckInTrendRecord) => number | null }) {
  const points = [...records].reverse().map(value).filter((item): item is number => item != null);
  const minimum = points.length ? Math.min(...points) : 0;
  const maximum = points.length ? Math.max(...points) : 0;
  const range = maximum - minimum || 1;
  const coordinates = points.map((item, index) => `${points.length === 1 ? 50 : (index / (points.length - 1)) * 100},${38 - ((item - minimum) / range) * 32}`).join(" ");
  const latest = points.at(-1);
  return <article className="rounded-2xl border border-field-line bg-white p-4 text-field-forest"><p className="text-sm font-bold text-field-muted">{title}</p><strong className="mt-1 block text-2xl">{latest == null ? "—" : `${latest}${unit}`}</strong><svg viewBox="0 0 100 44" role="img" aria-label={`${title} trend across ${points.length} check-ins`} className="mt-3 h-16 w-full overflow-visible"><line x1="0" y1="38" x2="100" y2="38" stroke="#D9D5CC" strokeWidth="1" />{coordinates && <polyline points={coordinates} fill="none" stroke="#2A2926" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}</svg><small className="text-field-muted">{points.length} weekly record{points.length === 1 ? "" : "s"}</small></article>;
}

export function CheckInTrends({ records }: { records: CheckInTrendRecord[] }) {
  if (!records.length) return <section className="rounded-2xl border border-dashed border-field-stone bg-white p-5 text-field-forest"><h2 className="font-black">Weekly trends</h2><p className="mt-1 text-field-muted">Trends appear after the first weekly check-in is saved.</p></section>;
  return <section className="space-y-4"><div><h2 className="text-2xl font-black">Weekly trends</h2><p className="opacity-75">Each point is one saved weekly check-in.</p></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><TrendCard title="Average weight" unit=" lb" records={records} value={(record) => record.averageWeight} /><TrendCard title="Hunger" unit="/5" records={records} value={(record) => record.hungerLevel} /><TrendCard title="Water per day" unit=" oz" records={records} value={(record) => record.waterOunces} /><TrendCard title="Sleep this week" unit=" hrs" records={records} value={(record) => record.sleepHours} /></div><div className="overflow-x-auto rounded-2xl border border-field-line bg-white text-field-forest"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b border-field-line bg-field-mist text-xs uppercase text-field-muted"><tr><th className="p-4">Week</th><th>Average weight</th><th>Hunger</th><th>Water/day</th><th>Sleep</th><th>Pain</th></tr></thead><tbody>{records.map((record) => <tr key={record.id} className="border-b border-field-line last:border-0"><td className="p-4 font-bold">{new Date(record.weekOf).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}</td><td>{record.averageWeight == null ? "—" : `${record.averageWeight} lb`}</td><td>{record.hungerLevel == null ? "—" : `${record.hungerLevel}/5`}</td><td>{record.waterOunces == null ? "—" : `${record.waterOunces} oz`}</td><td>{record.sleepHours == null ? "—" : `${record.sleepHours} hrs`}</td><td>{record.painLevel == null ? "—" : `${record.painLevel}/10`}</td></tr>)}</tbody></table></div></section>;
}
