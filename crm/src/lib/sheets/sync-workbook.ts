import "server-only";

import { prisma } from "@/lib/prisma";
import { clearSheetRange, readSheetRanges, writeSheetRange } from "./google-sheets";
import { trainerWorkbook, trainerWorkbookSource } from "./trainer-workbook";
import { checkSpreadsheetSource } from "./check-source";

export const EXERCISE_SHEET_HEADERS = [
  "NO. ",
  "EXERCISE",
  "EXERCISE NOTES",
  "VIDEO LINK",
  "FOCUS",
  "ROLE",
  "SUBCATEGORY",
  "CUES",
  "INTENT",
  "DEFAULT REST",
  "DEFAULT INTENSITY",
  "DEFAULT TARGET",
] as const;

type ParsedSheetExercise = {
  rowNumber: number | null;
  name: string;
  notes: string;
  videoUrl: string;
  focus: string;
  role: string;
  subcategory: string;
  cues: string;
  intent: string;
  defaultRest: string;
  defaultIntensity: string;
  defaultTarget: string;
};

type ProgramExerciseDefault = {
  movement: string;
  target: string;
  intensity: string;
  rest: string;
  cues: string;
  intent: string;
};

const cell = (row: unknown[], index: number) => String(row[index] ?? "").trim();

export function normalizeExerciseKey(value: string) {
  return value
    .toLowerCase()
    .replace(/\bbb\b/g, "barbell")
    .replace(/\bdb\b/g, "dumbbell")
    .replace(/\bkb\b/g, "kettlebell")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function inferExerciseTaxonomy(name: string): { focus: string; role: string; subcategory: string } {
  const n = name.toLowerCase();
  if (/\b(warm[\s-]?up|mobility|stretch|activation|cat[\s-]?cow|90\/90|bird dog|dead bug|dislocate|circles|thoracic|plank|pallof|roll[\s-]?out|crunch|leg raise|hollow|carry|breathing|foam|t-spine|world'?s greatest)\b/.test(n)) {
    if (/\b(plank|pallof|roll[\s-]?out|crunch|leg raise|hollow|dead bug|bird dog|ab|core|sit[\s-]?up|side bend|chop|lift)\b/.test(n)) {
      return { focus: "Full Body", role: "Secondary", subcategory: "Core" };
    }
    if (/\b(carry|walk|yoke|farmer)\b/.test(n)) {
      return { focus: "Full Body", role: "Secondary", subcategory: "Carry" };
    }
    return { focus: "Full Body", role: "Warm-Up", subcategory: "Mobility" };
  }
  if (/\b(squat|lunge|step[\s-]?up|split squat|leg press|hack|calf|tibialis|hamstring|leg curl|leg ext|glute|hip thrust|bridge|nordic|cossack|pistol|sissy|spanish|adductor|abductor)\b/.test(n)) {
    const primary = /\b(back squat|front squat|safety bar|box squat|zercher|hack squat|bulgarian|belt squat)\b/.test(n);
    const sub = /\b(lunge|step[\s-]?up|split|cossack|pistol|single[\s-]?leg)\b/.test(n)
      ? "Single-Leg"
      : /\b(squat)\b/.test(n)
        ? "Squat"
        : /\b(calf|tibialis)\b/.test(n)
          ? "Lower Leg"
          : "Posterior Chain";
    return { focus: "Legs", role: primary ? "Primary" : "Secondary", subcategory: sub };
  }
  if (/\b(deadlift|rdl|hinge|good morning|rack pull|pull[\s-]?up|chin[\s-]?up|pulldown|row|face pull|rear delt|shrug|bicep|curl|hammer|lat|pullover|back ext|reverse hyper|hyperextension)\b/.test(n)) {
    const isHinge = /\b(deadlift|rdl|hinge|good morning|rack pull)\b/.test(n);
    const isCurl = /\b(bicep|curl|hammer)\b/.test(n);
    const isVert = /\b(pull[\s-]?up|chin[\s-]?up|pulldown|lat|pullover)\b/.test(n);
    const primary = /\b(deadlift|rack pull|barbell row|pendlay|weighted pull)\b/.test(n);
    return {
      focus: "Pull",
      role: primary ? "Primary" : "Secondary",
      subcategory: isHinge ? "Hinge" : isCurl ? "Biceps" : isVert ? "Vertical Pull" : "Horizontal Pull",
    };
  }
  if (/\b(bench|press|push[\s-]?up|dip|fly|flye|chest|tricep|skull[\s-]?crusher|pushdown|lateral raise|front raise|shoulder|pec|landmine press|jm press|overhead)\b/.test(n)) {
    const primary = /\b(bench press|overhead press|push press|log press|incline bench|close[\s-]?grip bench|floor press|military press)\b/.test(n);
    const sub = /\b(tricep|skull|pushdown|dip)\b/.test(n)
      ? "Triceps"
      : /\b(overhead|shoulder|lateral|front raise|military|arnold|landmine press)\b/.test(n)
        ? "Vertical Push"
        : "Horizontal Push";
    return { focus: "Push", role: primary ? "Primary" : "Secondary", subcategory: sub };
  }
  if (/\b(sled|swing|clean|snatch|jerk|thruster|burpee|man[\s-]?maker|slam|throw|jump|hop|sprint|bike|row erg|ski|rope|sandbag)\b/.test(n)) {
    return { focus: "Full Body", role: "Secondary", subcategory: "Conditioning" };
  }
  return { focus: "Full Body", role: "Secondary", subcategory: "General" };
}

export function parseExerciseListingRows(rows: unknown[][]): ParsedSheetExercise[] {
  if (!rows.length) return [];

  // Find header row (typically row 3: ["NO. ", "EXERCISE", "EXERCISE NOTES", "VIDEO LINK", ...])
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const lowered = rows[i].map((v) => String(v ?? "").trim().toLowerCase());
    if (lowered.some((v) => v === "exercise" || v === "name")) {
      headerIdx = i;
      break;
    }
  }

  const headers = headerIdx >= 0 ? rows[headerIdx].map((v) => String(v ?? "").trim().toLowerCase()) : [];
  const colIndex = (candidates: string[], fallback: number) => {
    const idx = headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallback;
  };

  const numCol = colIndex(["no.", "no", "number", "#"], 0);
  const nameCol = colIndex(["exercise", "name"], 1);
  const notesCol = colIndex(["exercise notes", "notes"], 2);
  const videoCol = colIndex(["video link", "video_url", "video url", "video"], 3);
  const focusCol = headers.length > 4 ? colIndex(["focus"], 4) : -1;
  const roleCol = headers.length > 4 ? colIndex(["role"], 5) : -1;
  const subCol = headers.length > 4 ? colIndex(["subcategory", "sub"], 6) : -1;
  const cuesCol = headers.length > 4 ? colIndex(["cues"], 7) : -1;
  const intentCol = headers.length > 4 ? colIndex(["intent"], 8) : -1;
  const restCol = headers.length > 4 ? colIndex(["default rest", "default_rest", "rest"], 9) : -1;
  const intensityCol = headers.length > 4 ? colIndex(["default intensity", "default_intensity", "intensity"], 10) : -1;
  const targetCol = headers.length > 4 ? colIndex(["default target", "default_target", "target"], 11) : -1;

  const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  const parsed: ParsedSheetExercise[] = [];

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row.length) continue;
    const name = cell(row, nameCol);
    if (!name || name.toLowerCase() === "exercise" || name.toLowerCase() === "exercise list") continue;

    const rawNum = Number(cell(row, numCol));
    parsed.push({
      rowNumber: Number.isFinite(rawNum) && rawNum > 0 ? rawNum : null,
      name,
      notes: cell(row, notesCol),
      videoUrl: cell(row, videoCol),
      focus: focusCol >= 0 ? cell(row, focusCol) : "",
      role: roleCol >= 0 ? cell(row, roleCol) : "",
      subcategory: subCol >= 0 ? cell(row, subCol) : "",
      cues: cuesCol >= 0 ? cell(row, cuesCol) : "",
      intent: intentCol >= 0 ? cell(row, intentCol) : "",
      defaultRest: restCol >= 0 ? cell(row, restCol) : "",
      defaultIntensity: intensityCol >= 0 ? cell(row, intensityCol) : "",
      defaultTarget: targetCol >= 0 ? cell(row, targetCol) : "",
    });
  }

  return parsed;
}

export function parseTrainingProgramDefaults(rows: unknown[][]): Map<string, ProgramExerciseDefault> {
  const map = new Map<string, ProgramExerciseDefault>();
  if (!rows.length) return map;

  // Header row at index 0: DAY, SESSION FOCUS, MOVEMENT, SETS, REPS, RIR/RPE/WEIGHT, INTENSITY, INTENSITY DESC., REST, CUES, INTENT
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 3) continue;
    const dayCol = cell(row, 0);
    const movement = cell(row, 2);
    if (!movement || dayCol) continue; // Day banner rows have dayCol populated ("1 & 4", "2", etc.)
    const target = cell(row, 5);
    const intensity = cell(row, 6);
    const rest = cell(row, 8);
    const cues = cell(row, 9);
    const intent = cell(row, 10);
    if (!target && !intensity && !rest && !cues && !intent) continue;

    const key = normalizeExerciseKey(movement);
    if (key && !map.has(key)) {
      map.set(key, { movement, target, intensity, rest, cues, intent });
    }
  }
  return map;
}

const exactAliasMap: Record<string, string> = {
  "barbell squat": "barbell back squat",
  "barbell back squat": "barbell squat",
  "bunny hops": "bunny hop",
  "bunny hop": "bunny hops",
  "ab wheel rollout": "ab wheel roll out",
  "ab wheel roll out": "ab wheel rollout",
};

function findProgramDefault(name: string, defaults: Map<string, ProgramExerciseDefault>): ProgramExerciseDefault | null {
  const key = normalizeExerciseKey(name);
  if (defaults.has(key)) return defaults.get(key)!;
  const alias = exactAliasMap[key];
  if (alias && defaults.has(alias)) return defaults.get(alias)!;
  const singular = key.endsWith("s") ? key.slice(0, -1) : `${key}s`;
  if (defaults.has(singular)) return defaults.get(singular)!;
  const compact = key.replace(/\s+/g, "");
  for (const [candidateKey, value] of defaults.entries()) {
    if (candidateKey.replace(/\s+/g, "") === compact) return value;
  }
  return null;
}

function lookupVideoUrl(name: string, videoLookup: Map<string, string>): string | null {
  const key = normalizeExerciseKey(name);
  if (videoLookup.has(key)) return videoLookup.get(key)!;
  const alias = exactAliasMap[key];
  if (alias && videoLookup.has(alias)) return videoLookup.get(alias)!;
  const singular = key.endsWith("s") ? key.slice(0, -1) : `${key}s`;
  if (videoLookup.has(singular)) return videoLookup.get(singular)!;
  const compact = key.replace(/\s+/g, "");
  return videoLookup.get(compact) || null;
}

async function resolveSources(organizationId: string) {
  const sources = await prisma.externalDataSource.findMany({
    where: { organizationId, provider: "GOOGLE_SHEETS" },
  });
  const copySource =
    sources.find((s) => s.externalId === trainerWorkbook.id) ||
    sources.find((s) => s.sourceRole === "HUMAN_MIRROR") ||
    (await prisma.externalDataSource.upsert({
      where: {
        organizationId_provider_externalId: {
          organizationId,
          provider: "GOOGLE_SHEETS",
          externalId: trainerWorkbook.id,
        },
      },
      update: { title: trainerWorkbook.title, url: trainerWorkbook.url, sourceRole: "HUMAN_MIRROR" },
      create: {
        organizationId,
        externalId: trainerWorkbook.id,
        title: trainerWorkbook.title,
        url: trainerWorkbook.url,
        purpose: "Working copy synced with the app (the only sheet our app edits).",
        sourceRole: "HUMAN_MIRROR",
        manifestVersion: trainerWorkbook.manifestVersion,
      },
    }));

  const mainSource =
    sources.find((s) => s.externalId === trainerWorkbookSource.id) ||
    sources.find((s) => s.sourceRole === "SOURCE") ||
    null;

  return { copySource, mainSource };
}

function formatSentenceCase(value: string): string {
  if (!value) return "";
  // Keep mixed-case text as-is; soften ALL-CAPS spreadsheet notes into readable text
  const letters = value.replace(/[^A-Za-z]/g, "");
  if (letters.length > 8 && letters === letters.toUpperCase()) {
    return value
      .toLowerCase()
      .replace(/(^\s*[a-z]|[.!?]\s+[a-z])/g, (m) => m.toUpperCase());
  }
  return value;
}

function toTitleWord(value: string): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/**
 * Import Exercise Listing (and matching Training Program defaults) from Our Copy -> PostgreSQL.
 * Preserves existing non-empty SQL fields when a sheet cell is blank.
 */
export async function importCopyToApp(organizationId: string, actorId?: string) {
  const { copySource } = await resolveSources(organizationId);
  const ranges = await readSheetRanges(
    copySource.externalId,
    ["'Exercise Listing'!A1:L1000", "'TRAINING PROGRAM - PH1 WK1'!B2:L50"],
    "FORMATTED_VALUE",
  );

  const sheetExercises = parseExerciseListingRows(ranges[0]?.values || []);
  const programDefaults = parseTrainingProgramDefaults(ranges[1]?.values || []);

  if (!sheetExercises.length) {
    throw new Error("No exercises were found in Exercise Listing on the Copy workbook.");
  }

  const existingEntries = await prisma.exerciseLibraryEntry.findMany({
    where: { organizationId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  const existingByKey = new Map<string, typeof existingEntries>();
  for (const entry of existingEntries) {
    const key = normalizeExerciseKey(entry.name);
    const list = existingByKey.get(key) || [];
    list.push(entry);
    existingByKey.set(key, list);
  }

  let updatedCount = 0;
  let createdCount = 0;
  let videoCount = 0;
  let defaultsFilledCount = 0;

  // Deduplicate incoming rows by normalized name (last row wins if duplicated)
  const uniqueSheet = new Map<string, ParsedSheetExercise>();
  for (const row of sheetExercises) {
    uniqueSheet.set(normalizeExerciseKey(row.name), row);
  }

  const videoLookup = new Map<string, string>();

  await prisma.$transaction(async (tx) => {
    let sortCursor = 0;
    for (const [key, sheetRow] of uniqueSheet.entries()) {
      sortCursor += 1;
      const progDef = findProgramDefault(sheetRow.name, programDefaults);
      const matchedExisting = existingByKey.get(key) || [];

      const sheetNotes = sheetRow.notes || null;
      const sheetVideo = sheetRow.videoUrl || null;
      const sheetCues = sheetRow.cues || (progDef?.cues ? formatSentenceCase(progDef.cues) : null);
      const sheetIntent = sheetRow.intent || (progDef?.intent ? formatSentenceCase(progDef.intent) : null);
      const sheetRest = sheetRow.defaultRest || (progDef?.rest ? progDef.rest.toLowerCase() : null);
      const sheetIntensity = sheetRow.defaultIntensity || (progDef?.intensity ? toTitleWord(progDef.intensity) : null);
      const sheetTarget = sheetRow.defaultTarget || progDef?.target || null;

      if (sheetVideo) {
        videoCount += 1;
        videoLookup.set(key, sheetVideo);
        videoLookup.set(key.replace(/\s+/g, ""), sheetVideo);
      }

      if (matchedExisting.length > 0) {
        for (const existing of matchedExisting) {
          const nextNotes = sheetNotes ?? existing.notes;
          const nextVideo = sheetVideo ?? existing.videoUrl;
          const nextCues = sheetCues ?? existing.cues;
          const nextIntent = sheetIntent ?? existing.intent;
          const nextRest = sheetRest ?? existing.defaultRest;
          const nextIntensity = sheetIntensity ?? existing.defaultIntensity;
          const nextTarget = sheetTarget ?? existing.defaultTarget;
          if (nextCues || nextIntent || nextRest || nextIntensity || nextTarget) defaultsFilledCount += 1;

          await tx.exerciseLibraryEntry.update({
            where: { id: existing.id },
            data: {
              notes: nextNotes,
              videoUrl: nextVideo,
              cues: nextCues,
              intent: nextIntent,
              defaultRest: nextRest,
              defaultIntensity: nextIntensity,
              defaultTarget: nextTarget,
              subcategory: sheetRow.subcategory || existing.subcategory,
              sortOrder: sheetRow.rowNumber ?? sortCursor,
            },
          });
          updatedCount += 1;
        }
      } else {
        const inferred = inferExerciseTaxonomy(sheetRow.name);
        const focus = sheetRow.focus || inferred.focus;
        const role = sheetRow.role || inferred.role;
        const subcategory = sheetRow.subcategory || inferred.subcategory;
        if (sheetCues || sheetIntent || sheetRest || sheetIntensity || sheetTarget) defaultsFilledCount += 1;

        await tx.exerciseLibraryEntry.upsert({
          where: {
            organizationId_name_focus_role: {
              organizationId,
              name: sheetRow.name,
              focus,
              role,
            },
          },
          update: {
            subcategory,
            notes: sheetNotes,
            videoUrl: sheetVideo,
            cues: sheetCues,
            intent: sheetIntent,
            defaultRest: sheetRest,
            defaultIntensity: sheetIntensity,
            defaultTarget: sheetTarget,
            active: true,
          },
          create: {
            organizationId,
            name: sheetRow.name,
            focus,
            role,
            subcategory,
            notes: sheetNotes,
            videoUrl: sheetVideo,
            cues: sheetCues,
            intent: sheetIntent,
            defaultRest: sheetRest,
            defaultIntensity: sheetIntensity,
            defaultTarget: sheetTarget,
            active: true,
            sortOrder: sheetRow.rowNumber ?? sortCursor,
          },
        });
        createdCount += 1;
      }
    }

    // Ensure every movement from TRAINING PROGRAM - PH1 WK1 is present with its real defaults
    const keptKeys = new Set<string>([...uniqueSheet.keys()]);
    let progSort = uniqueSheet.size + 10;
    for (const [progKey, progDef] of programDefaults.entries()) {
      const alias = exactAliasMap[progKey];
      if (uniqueSheet.has(progKey) || (alias && uniqueSheet.has(alias))) continue;
      keptKeys.add(progKey);
      const matchedVideo = lookupVideoUrl(progDef.movement, videoLookup);
      const existingProgRows = existingByKey.get(progKey) || [];
      if (existingProgRows.length > 0) {
        for (const existing of existingProgRows) {
          await tx.exerciseLibraryEntry.update({
            where: { id: existing.id },
            data: {
              videoUrl: existing.videoUrl || matchedVideo,
              cues: existing.cues || (progDef.cues ? formatSentenceCase(progDef.cues) : null),
              intent: existing.intent || (progDef.intent ? formatSentenceCase(progDef.intent) : null),
              defaultRest: existing.defaultRest || (progDef.rest ? progDef.rest.toLowerCase() : null),
              defaultIntensity: existing.defaultIntensity || (progDef.intensity ? toTitleWord(progDef.intensity) : null),
              defaultTarget: existing.defaultTarget || progDef.target || null,
            },
          });
        }
      } else {
        progSort += 1;
        const inferred = inferExerciseTaxonomy(progDef.movement);
        await tx.exerciseLibraryEntry.upsert({
          where: {
            organizationId_name_focus_role: {
              organizationId,
              name: toTitleWord(progDef.movement),
              focus: inferred.focus,
              role: inferred.role,
            },
          },
          update: {
            videoUrl: matchedVideo,
            cues: progDef.cues ? formatSentenceCase(progDef.cues) : null,
            intent: progDef.intent ? formatSentenceCase(progDef.intent) : null,
            defaultRest: progDef.rest ? progDef.rest.toLowerCase() : null,
            defaultIntensity: progDef.intensity ? toTitleWord(progDef.intensity) : null,
            defaultTarget: progDef.target || null,
            active: true,
          },
          create: {
            organizationId,
            name: toTitleWord(progDef.movement),
            focus: inferred.focus,
            role: inferred.role,
            subcategory: inferred.subcategory,
            videoUrl: matchedVideo,
            cues: progDef.cues ? formatSentenceCase(progDef.cues) : null,
            intent: progDef.intent ? formatSentenceCase(progDef.intent) : null,
            defaultRest: progDef.rest ? progDef.rest.toLowerCase() : null,
            defaultIntensity: progDef.intensity ? toTitleWord(progDef.intensity) : null,
            defaultTarget: progDef.target || null,
            active: true,
            sortOrder: progSort,
          },
        });
      }
    }

    // Purge blank placeholder seed rows that are NOT in Jon's Exercise Listing or Training Program
    const placeholderIds = existingEntries
      .filter((entry) => {
        const key = normalizeExerciseKey(entry.name);
        if (keptKeys.has(key)) return false;
        const hasAnyData = Boolean(
          entry.videoUrl ||
            entry.notes ||
            entry.cues ||
            entry.intent ||
            entry.defaultRest ||
            entry.defaultIntensity ||
            entry.defaultTarget,
        );
        return !hasAnyData;
      })
      .map((entry) => entry.id);

    if (placeholderIds.length > 0) {
      await tx.exerciseLibraryEntry.deleteMany({ where: { id: { in: placeholderIds } } });
    }

    // Also remove duplicate alias seed rows if the canonical Jon sheet row already exists (e.g. "Ab Wheel Rollout" vs "Ab Wheel Roll Out")
    for (const [aliasKey, canonicalKey] of Object.entries(exactAliasMap)) {
      if (uniqueSheet.has(canonicalKey) && !uniqueSheet.has(aliasKey)) {
        const aliasRows = existingByKey.get(aliasKey) || [];
        if (aliasRows.length > 0) {
          await tx.exerciseLibraryEntry.deleteMany({ where: { id: { in: aliasRows.map((r) => r.id) } } });
        }
      }
    }

    // Also attach video URLs to active WorkoutTemplateExercise rows where movement matches
    const activeExercises = await tx.workoutTemplateExercise.findMany({
      where: {
        videoUrl: null,
        workoutTemplate: { revision: { active: true, program: { organizationId } } },
      },
      select: { id: true, movement: true },
    });

    for (const item of activeExercises) {
      const url = lookupVideoUrl(item.movement, videoLookup);
      if (url) {
        await tx.workoutTemplateExercise.update({ where: { id: item.id }, data: { videoUrl: url } });
      }
    }
  });

  // Record latest check & mark Copy in sync
  const check = await checkSpreadsheetSource(copySource.id, organizationId, actorId).catch(() => null);
  await prisma.externalDataSource.update({
    where: { id: copySource.id },
    data: {
      title: trainerWorkbook.title,
      status: "IN_SYNC",
      lastSyncedAt: new Date(),
      ...(check ? { lastAppliedFingerprint: (await prisma.externalDataSource.findUnique({ where: { id: copySource.id }, select: { lastObservedFingerprint: true } }))?.lastObservedFingerprint || undefined } : {}),
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId,
      action: "spreadsheet.imported_copy_to_app",
      entityType: "ExternalDataSource",
      entityId: copySource.id,
      metadata: { sheetRows: uniqueSheet.size, createdCount, updatedCount, videoCount, defaultsFilledCount },
    },
  });

  return {
    sheetRows: uniqueSheet.size,
    createdCount,
    updatedCount,
    videoCount,
    defaultsFilledCount,
  };
}

/**
 * Sync Jon's Main (read-only) -> Our Copy (preserving app-side Columns E-L) -> App SQL.
 */
export async function syncMainToCopyAndApp(organizationId: string, actorId?: string) {
  const { copySource, mainSource } = await resolveSources(organizationId);
  if (!mainSource) {
    throw new Error("Jon's Main workbook is not registered yet. Add it in Spreadsheet sources first.");
  }

  // 1. Read Jon's Main (read-only) and Our Copy (to preserve app-side columns E-L)
  const [mainRanges, copyRanges] = await Promise.all([
    readSheetRanges(
      mainSource.externalId,
      ["'Exercise Listing'!A1:L1000", "'TRAINING PROGRAM - PH1 WK1'!B2:L50"],
      "FORMATTED_VALUE",
    ),
    readSheetRanges(copySource.externalId, ["'Exercise Listing'!A1:L1000"], "FORMATTED_VALUE"),
  ]);

  const mainExercises = parseExerciseListingRows(mainRanges[0]?.values || []);
  const copyExercises = parseExerciseListingRows(copyRanges[0]?.values || []);
  const mainProgramRows = mainRanges[1]?.values || [];

  if (!mainExercises.length) {
    throw new Error("No exercises found in Exercise Listing on Jon's Main workbook.");
  }

  // Index existing Copy rows by normalized name so app-managed E-L columns aren't lost
  const copyByKey = new Map<string, ParsedSheetExercise>();
  for (const row of copyExercises) copyByKey.set(normalizeExerciseKey(row.name), row);

  const mergedRows: (string | number)[][] = [[...EXERCISE_SHEET_HEADERS]];
  const seenKeys = new Set<string>();
  let nextNum = 0;

  for (const mainRow of mainExercises) {
    const key = normalizeExerciseKey(mainRow.name);
    seenKeys.add(key);
    const existingCopy = copyByKey.get(key);
    const rowNum = mainRow.rowNumber ?? nextNum + 1;
    nextNum = Math.max(nextNum, rowNum);

    mergedRows.push([
      rowNum,
      mainRow.name,
      mainRow.notes || existingCopy?.notes || "",
      mainRow.videoUrl || existingCopy?.videoUrl || "",
      mainRow.focus || existingCopy?.focus || "",
      mainRow.role || existingCopy?.role || "",
      mainRow.subcategory || existingCopy?.subcategory || "",
      mainRow.cues || existingCopy?.cues || "",
      mainRow.intent || existingCopy?.intent || "",
      mainRow.defaultRest || existingCopy?.defaultRest || "",
      mainRow.defaultIntensity || existingCopy?.defaultIntensity || "",
      mainRow.defaultTarget || existingCopy?.defaultTarget || "",
    ]);
  }

  // Keep any extra exercises that were created in the App / Copy and aren't in Main yet
  for (const copyRow of copyExercises) {
    const key = normalizeExerciseKey(copyRow.name);
    if (seenKeys.has(key)) continue;
    nextNum += 1;
    mergedRows.push([
      nextNum,
      copyRow.name,
      copyRow.notes,
      copyRow.videoUrl,
      copyRow.focus,
      copyRow.role,
      copyRow.subcategory,
      copyRow.cues,
      copyRow.intent,
      copyRow.defaultRest,
      copyRow.defaultIntensity,
      copyRow.defaultTarget,
    ]);
  }

  // 2. Write merged Exercise Listing + Training Program into Our Copy ONLY
  await clearSheetRange(copySource.externalId, "'Exercise Listing'!A3:L1000");
  await writeSheetRange(copySource.externalId, `'Exercise Listing'!A3:L${mergedRows.length + 2}`, mergedRows);

  if (mainProgramRows.length) {
    const paddedProgram = mainProgramRows.map((row) =>
      Array.from({ length: 11 }, (_, idx) => String(row[idx] ?? "")),
    );
    await writeSheetRange(
      copySource.externalId,
      `'TRAINING PROGRAM - PH1 WK1'!B2:L${paddedProgram.length + 1}`,
      paddedProgram,
    );
  }

  // Mark Main as checked
  await checkSpreadsheetSource(mainSource.id, organizationId, actorId).catch(() => null);
  await prisma.externalDataSource.update({
    where: { id: mainSource.id },
    data: { lastSyncedAt: new Date(), status: "IN_SYNC" },
  });

  // 3. Import Our Copy -> App SQL
  const imported = await importCopyToApp(organizationId, actorId);

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId,
      action: "spreadsheet.synced_main_to_copy",
      entityType: "ExternalDataSource",
      entityId: copySource.id,
      metadata: { mainRows: mainExercises.length, copyRowsWritten: mergedRows.length - 1, ...imported },
    },
  });

  return {
    mainRows: mainExercises.length,
    copyRowsWritten: mergedRows.length - 1,
    ...imported,
  };
}

/**
 * Push App SQL Training Library -> Our Copy's Exercise Listing tab (A3:L...).
 * Strictly writes ONLY to Our Copy, never to Jon's Main sheet.
 */
export async function pushAppToCopy(organizationId: string, actorId?: string) {
  const { copySource } = await resolveSources(organizationId);
  const [sqlEntries, copyRanges] = await Promise.all([
    prisma.exerciseLibraryEntry.findMany({
      where: { organizationId, active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    readSheetRanges(copySource.externalId, ["'Exercise Listing'!A1:L1000"], "FORMATTED_VALUE"),
  ]);

  const existingSheet = parseExerciseListingRows(copyRanges[0]?.values || []);
  const sqlByKey = new Map<string, (typeof sqlEntries)[number]>();
  for (const entry of sqlEntries) {
    const key = normalizeExerciseKey(entry.name);
    if (!sqlByKey.has(key)) sqlByKey.set(key, entry);
  }

  const outRows: (string | number)[][] = [[...EXERCISE_SHEET_HEADERS]];
  const writtenKeys = new Set<string>();
  let maxNum = 0;

  // Preserve original sheet ordering & row numbers first
  for (const row of existingSheet) {
    const key = normalizeExerciseKey(row.name);
    if (writtenKeys.has(key)) continue;
    writtenKeys.add(key);
    const sql = sqlByKey.get(key);
    const num = row.rowNumber ?? maxNum + 1;
    maxNum = Math.max(maxNum, num);

    outRows.push([
      num,
      sql?.name || row.name,
      sql?.notes ?? row.notes,
      sql?.videoUrl ?? row.videoUrl,
      sql?.focus ?? row.focus,
      sql?.role ?? row.role,
      sql?.subcategory ?? row.subcategory,
      sql?.cues ?? row.cues,
      sql?.intent ?? row.intent,
      sql?.defaultRest ?? row.defaultRest,
      sql?.defaultIntensity ?? row.defaultIntensity,
      sql?.defaultTarget ?? row.defaultTarget,
    ]);
  }

  // Append any new exercises created in the App
  for (const entry of sqlEntries) {
    const key = normalizeExerciseKey(entry.name);
    if (writtenKeys.has(key)) continue;
    writtenKeys.add(key);
    maxNum += 1;
    outRows.push([
      maxNum,
      entry.name,
      entry.notes || "",
      entry.videoUrl || "",
      entry.focus || "",
      entry.role || "",
      entry.subcategory || "",
      entry.cues || "",
      entry.intent || "",
      entry.defaultRest || "",
      entry.defaultIntensity || "",
      entry.defaultTarget || "",
    ]);
  }

  await clearSheetRange(copySource.externalId, "'Exercise Listing'!A3:L1000");
  await writeSheetRange(copySource.externalId, `'Exercise Listing'!A3:L${outRows.length + 2}`, outRows);

  await checkSpreadsheetSource(copySource.id, organizationId, actorId).catch(() => null);
  const refreshed = await prisma.externalDataSource.findUnique({
    where: { id: copySource.id },
    select: { lastObservedFingerprint: true },
  });
  await prisma.externalDataSource.update({
    where: { id: copySource.id },
    data: {
      status: "IN_SYNC",
      lastSyncedAt: new Date(),
      lastAppliedFingerprint: refreshed?.lastObservedFingerprint || undefined,
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId,
      action: "spreadsheet.pushed_app_to_copy",
      entityType: "ExternalDataSource",
      entityId: copySource.id,
      metadata: { rowsWritten: outRows.length - 1 },
    },
  });

  return { rowsWritten: outRows.length - 1 };
}
