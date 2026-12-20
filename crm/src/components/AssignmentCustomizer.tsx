"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type Option = { id: string; label: string };
type Override = {
  id: string;
  category: string;
  targetId: string | null;
  field: string;
  value: unknown;
  action: string;
  scope: string;
  weekNumber: number | null;
  revision: number;
  createdAt: string;
};

const input = "rounded-lg border border-field-stone bg-white px-3 py-2 text-sm";

export function AssignmentCustomizer({
  assignmentId,
  durationWeeks,
  nutrition,
  habits,
  exercises,
  overrides,
}: {
  assignmentId: string;
  durationWeeks: number;
  nutrition: Record<string, number | null> | null;
  habits: Option[];
  exercises: Option[];
  overrides: Override[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(payload: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    const response = await fetch(
      `/api/program-assignments/${assignmentId}/overrides`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) return setMessage(body.error || "Could not save");
    setMessage("Saved as a new revision.");
    router.refresh();
  }

  function payload(event: FormEvent<HTMLFormElement>, category: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const raw = String(data.get("value") || "");
    const field = String(data.get("field"));
    const numeric = category === "NUTRITION";
    void save({
      category,
      targetId: data.get("targetId") || null,
      field,
      value: numeric ? Number(raw) : raw,
      scope: data.get("scope"),
      weekNumber:
        data.get("scope") === "WEEK" ? Number(data.get("weekNumber")) : null,
    });
  }

  const scope = (
    <>
      <select name="scope" className={input}>
        <option value="ASSIGNMENT">Entire assignment</option>
        <option value="WEEK">One week</option>
      </select>
      <input
        name="weekNumber"
        type="number"
        min="1"
        max={durationWeeks}
        placeholder="Week"
        className={input}
      />
    </>
  );
  return (
    <div className="space-y-8">
      {nutrition && (
        <section>
          <h2 className="text-lg font-black">Nutrition</h2>
          <p className="mb-3 text-sm text-field-muted">
            Program defaults remain unchanged. Set only what differs for this
            athlete.
          </p>
          <form
            onSubmit={(event) => payload(event, "NUTRITION")}
            className="grid gap-2 border-y border-field-line py-3 md:grid-cols-[1fr_1fr_1fr_100px_auto]"
          >
            <select name="field" className={input}>
              {Object.entries({
                caloriesTarget: "Calories",
                proteinGrams: "Protein (g)",
                carbsGrams: "Carbs (g)",
                fatGrams: "Fat (g)",
                waterOunces: "Water (oz)",
              }).map(([key, label]) => (
                <option key={key} value={key}>
                  {label} · template {nutrition[key] ?? "—"}
                </option>
              ))}
            </select>
            <input
              name="value"
              type="number"
              min="0"
              required
              placeholder="Athlete target"
              className={input}
            />
            {scope}
            <button
              disabled={busy}
              className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white"
            >
              Save
            </button>
          </form>
        </section>
      )}
      {exercises.length > 0 && (
        <section>
          <h2 className="text-lg font-black">Workout</h2>
          <p className="mb-3 text-sm text-field-muted">
            Change one prescription field without editing the reusable program.
          </p>
          <form
            onSubmit={(event) => payload(event, "WORKOUT")}
            className="grid gap-2 border-y border-field-line py-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr_100px_auto]"
          >
            <select name="targetId" required className={input}>
              {exercises.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <select name="field" className={input}>
              {[
                "movement",
                "sets",
                "reps",
                "target",
                "intensity",
                "rest",
                "cues",
                "intent",
              ].map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
            <input
              name="value"
              required
              placeholder="New value"
              className={input}
            />
            {scope}
            <button
              disabled={busy}
              className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white"
            >
              Save
            </button>
          </form>
        </section>
      )}
      {habits.length > 0 && (
        <section>
          <h2 className="text-lg font-black">Habits</h2>
          <form
            onSubmit={(event) => payload(event, "HABIT")}
            className="mt-3 grid gap-2 border-y border-field-line py-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr_100px_auto]"
          >
            <select name="targetId" required className={input}>
              {habits.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <select name="field" className={input}>
              <option value="target">target</option>
              <option value="title">title</option>
              <option value="instructions">instructions</option>
            </select>
            <input
              name="value"
              required
              placeholder="Athlete-specific value"
              className={input}
            />
            {scope}
            <button
              disabled={busy}
              className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white"
            >
              Save
            </button>
          </form>
        </section>
      )}
      {message && <p className="text-sm font-bold">{message}</p>}
      <section>
        <h2 className="text-lg font-black">Change history</h2>
        <div className="mt-2 overflow-x-auto border-y border-field-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="text-xs uppercase text-field-muted">
                <th className="py-2">When</th>
                <th>Area</th>
                <th>Field</th>
                <th>Scope</th>
                <th>Value</th>
                <th>Revision</th>
              </tr>
            </thead>
            <tbody>
              {overrides.map((item) => (
                <tr key={item.id} className="border-t border-field-line">
                  <td className="py-2">
                    {new Date(item.createdAt).toLocaleString()}
                  </td>
                  <td>{item.category}</td>
                  <td>{item.field}</td>
                  <td>
                    {item.scope}
                    {item.weekNumber ? ` ${item.weekNumber}` : ""}
                  </td>
                  <td>
                    {item.action === "RESET"
                      ? "Reset"
                      : String(item.value ?? "—")}
                  </td>
                  <td>v{item.revision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
