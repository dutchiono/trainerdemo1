const exercise = "'Exercise Listing'";
const program = "'TRAINING PROGRAM - PH1 WK1'";
const columns = "ABCDEFGHIJKL";
const expectedHeaders = ["no.", "exercise", "exercise notes", "video link", "focus", "role", "subcategory", "cues", "intent", "default rest", "default intensity", "default target"];
export const exerciseMirrorRange = exercise + "!A1:L1000";
export const programMirrorRange = program + "!B2:L50";
type Scalar = string | number | boolean;
export type MirrorRange = { range: string; majorDimension: "ROWS"; values: Scalar[][] };
const text = (v: unknown) => String(v ?? "").trim();
const occupied = (v: unknown) => v !== null && v !== undefined && v !== "";
const literal = (v: unknown): v is Scalar => (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean" || (typeof v === "string" && Boolean(v.trim()));
const formula = (v: unknown) => typeof v === "string" && v.startsWith("=");
const cell = (sheet: string, col: number, row: number, value: Scalar): MirrorRange => ({
  range: sheet + "!" + columns[col] + row, majorDimension: "ROWS", values: [[value]],
});

export function guardMirrorDestination(id: string, protectedIds: readonly string[]) {
  if (!id || id.trim() !== id || protectedIds.includes(id)) throw new Error("Safety lock: the mirror must be separate from the source workbook.");
}

export function planExerciseWrites(existing: unknown[][], incoming: unknown[][], normalize: (name: string) => string) {
  if (existing.length > 1000 || !expectedHeaders.every((header, col) => text(existing[2]?.[col]).toLowerCase() === header)) {
    throw new Error("Safety lock: Exercise Listing must have the expected A3:L3 header and stay within row 1000.");
  }
  const indexed = new Map<string, number[]>();
  const candidates = new Map<string, unknown[][]>();
  let end = 3, number = 0;
  for (let i = 3; i < existing.length; i += 1) {
    const row = existing[i] ?? [];
    if (row.slice(0, 12).some(occupied)) end = i + 1;
    const n = Number(text(row[0]));
    if (Number.isSafeInteger(n) && n > number) number = n;
    const key = normalize(text(row[1]));
    if (key) indexed.set(key, [...(indexed.get(key) || []), i + 1]);
  }
  for (const row of incoming) {
    const key = normalize(text(row[1]));
    if (key) candidates.set(key, [...(candidates.get(key) || []), row]);
  }
  const writes: MirrorRange[] = [];
  let rowsWritten = 0, skippedAmbiguous = 0;
  for (const [key, rows] of candidates) {
    const targets = indexed.get(key) || [];
    if (targets.length > 1 || rows.length > 1) {
      skippedAmbiguous += 1;
      continue;
    }
    const row = rows[0];
    if (!targets.length) {
      if (++end > 1000 || !Number.isSafeInteger(++number)) throw new Error("Safety lock: the mirror catalog reached its supported bounds.");
      const data = row.slice(1, 12);
      writes.push({ range: exercise + "!A" + end + ":L" + end, values: [[number, ...Array.from({ length: 11 }, (_, index) => {
        const value = data[index]; return literal(value) ? value : "";
      })]], majorDimension: "ROWS" });
      rowsWritten += 1;
      continue;
    }
    const target = targets[0];
    const before = existing[target - 1];
    const count = writes.length;
    // Omit A/B identity and C/H Notes/Cues entirely from existing-row writes.
    for (const col of [3, 4, 5, 6, 8, 9, 10, 11]) {
      const value = row[col];
      if (literal(value) && !formula(before[col]) && value !== before[col]) writes.push(cell(exercise, col, target, value));
    }
    if (count !== writes.length) rowsWritten += 1;
  }
  return { writes, rowsWritten, skippedAmbiguous };
}

export function planProgramWrites(existing: unknown[][], incoming: unknown[][]) {
  if (incoming.length > 49 || existing.length > 49) throw new Error("Safety lock: the training program exceeds B2:L50.");
  if (incoming.length && text(existing[0]?.[2]).toLowerCase() !== "movement") {
    throw new Error("Safety lock: the mirror training program needs its Movement header at D2.");
  }
  const writes: MirrorRange[] = [];
  for (let i = 1; i < incoming.length; i += 1) for (let col = 0; col < 11; col += 1) {
    const value = incoming[i]?.[col], saved = existing[i]?.[col];
    if (literal(value) && !formula(saved) && !(col === 9 && occupied(saved)) && value !== saved) writes.push(cell(program, col + 1, i + 2, value));
  }
  return writes;
}

export function matchesMirrorSnapshot(first: unknown, second: unknown) {
  return JSON.stringify(first) === JSON.stringify(second);
}

export async function submitMirrorBatch(id: string, protectedIds: readonly string[], writes: readonly MirrorRange[], token: string, send: typeof fetch = fetch) {
  guardMirrorDestination(id, protectedIds);
  if (!writes.length) return;
  const payload = JSON.stringify({ valueInputOption: "RAW", data: writes, includeValuesInResponse: false });
  if (new TextEncoder().encode(payload).length > 1_800_000) throw new Error("Safety lock: update too large for one atomic batch.");
  const response = await send(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values:batchUpdate`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: payload, cache: "no-store",
  });
  // Do not echo remote response data or retry an ambiguous outcome.
  if (!response.ok) throw new Error(`Google did not confirm the atomic mirror update (HTTP ${response.status}). Refresh the mirror before retrying.`);
}
