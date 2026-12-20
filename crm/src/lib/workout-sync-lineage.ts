import { createHash } from "node:crypto";

type SourceItem = { id: string; logicalId: string | null };
type SourceWorkout = SourceItem & { exercises: SourceItem[] };
type DraftWorkout = { sourceId?: string; exercises: { sourceId?: string }[] };

/**
 * Copy identities only from the selected source revision, and restrict exercise
 * identities to their existing parent. A spreadsheet/imported legacy row starts
 * its lineage at its physical ID; unrelated imports are never guessed.
 */
export function resolveWorkoutLineage(source: SourceWorkout[], draft: DraftWorkout[], revisionKey: string) {
  const makeId = (position: string) => "wl_" + createHash("sha256").update(revisionKey + ":" + position).digest("hex");
  const logical = (row: SourceItem) => row.logicalId || row.id;
  const matched = new Set<string>();
  const exercisesMatched = new Set<string>();
  const result = [];
  for (const [index, item] of draft.entries()) {
    const old = item.sourceId ? source.filter((x) => logical(x) === item.sourceId) : [];
    if (item.sourceId && (old.length !== 1 || matched.has(item.sourceId))) return null;
    if (item.sourceId) matched.add(item.sourceId);
    const id = item.sourceId || makeId(String(index));
    const exercises = [];
    for (const [n, ex] of item.exercises.entries()) {
      const reference = old[0]?.exercises.filter((x) => logical(x) === ex.sourceId);
      if (ex.sourceId && (reference?.length !== 1 || exercisesMatched.has(ex.sourceId))) return null;
      if (ex.sourceId) exercisesMatched.add(ex.sourceId);
      exercises.push(ex.sourceId || makeId(index + "/" + n));
    }
    result.push({ id, exercises });
  }
  return result;
}
