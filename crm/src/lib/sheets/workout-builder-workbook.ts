export type WorkoutBuilderExercise = {
  name: string;
  role: string;
  focus: string;
  subcategory: string;
  equipment: string;
  notes: string;
};

export type WorkoutBuilderSessionExercise = {
  movement: string;
  sets: string;
  reps: string;
  target: string;
  rest: string;
  notes: string;
};

export type WorkoutBuilderSession = {
  name: string;
  focus: string;
  weekBlock: string;
  bodyWeight: string;
  notes: string;
  exercises: WorkoutBuilderSessionExercise[];
};

const text = (value: unknown) => String(value ?? "").trim();

function headerMap(row: unknown[]) {
  return new Map(row.map((value, index) => [text(value).toLowerCase(), index]));
}

export function parseWorkoutBuilderExercises(rows: unknown[][]): WorkoutBuilderExercise[] {
  const headerIndex = rows.findIndex((row) => row.some((value) => text(value).toLowerCase() === "exercise"));
  if (headerIndex < 0) throw new Error("Exercise Library is missing its Exercise header.");
  const headers = headerMap(rows[headerIndex]);
  const column = (name: string) => headers.get(name.toLowerCase()) ?? -1;
  const exerciseColumn = column("Exercise");
  const roleColumn = column("Role");
  const focusColumn = column("Focus");
  const subcategoryColumn = column("Subcategory");
  const equipmentColumn = column("Equipment");
  const notesColumn = column("Notes / cues");
  if ([exerciseColumn, roleColumn, focusColumn].some((index) => index < 0)) {
    throw new Error("Exercise Library needs Exercise, Role, and Focus columns.");
  }

  return rows.slice(headerIndex + 1).flatMap((row) => {
    const name = text(row[exerciseColumn]);
    const role = text(row[roleColumn]);
    const focus = text(row[focusColumn]);
    if (!name || !role || !focus) return [];
    return [{
      name,
      role,
      focus,
      subcategory: subcategoryColumn >= 0 ? text(row[subcategoryColumn]) : "",
      equipment: equipmentColumn >= 0 ? text(row[equipmentColumn]) : "",
      notes: notesColumn >= 0 ? text(row[notesColumn]) : "",
    }];
  });
}

export function parseWorkoutBuilderSession(name: string, rows: unknown[][]): WorkoutBuilderSession | null {
  const valueRightOf = (label: string) => {
    for (const row of rows) {
      const index = row.findIndex((value) => text(value).toLowerCase() === label.toLowerCase());
      if (index >= 0) return text(row[index + 1]);
    }
    return "";
  };
  const headerIndex = rows.findIndex((row) => row.some((value) => text(value).toLowerCase() === "slot") && row.some((value) => text(value).toLowerCase() === "exercise"));
  if (headerIndex < 0) return null;
  const headers = headerMap(rows[headerIndex]);
  const column = (label: string) => headers.get(label.toLowerCase()) ?? -1;
  const exerciseColumn = column("Exercise");
  const setsColumn = column("Sets");
  const repsColumn = column("Reps");
  const loadColumn = column("Load (lb)");
  const rpeColumn = column("RPE");
  const restColumn = column("Rest");
  const notesColumn = column("Notes");
  if (exerciseColumn < 0) return null;

  const exercises = rows.slice(headerIndex + 1).flatMap((row) => {
    const movement = text(row[exerciseColumn]);
    if (!movement) return [];
    const load = loadColumn >= 0 ? text(row[loadColumn]) : "";
    const rpe = rpeColumn >= 0 ? text(row[rpeColumn]) : "";
    return [{
      movement,
      sets: setsColumn >= 0 ? text(row[setsColumn]) : "",
      reps: repsColumn >= 0 ? text(row[repsColumn]) : "",
      target: [load && `Load ${load} lb`, rpe && `RPE ${rpe}`].filter(Boolean).join(" · "),
      rest: restColumn >= 0 ? text(row[restColumn]) : "",
      notes: notesColumn >= 0 ? text(row[notesColumn]) : "",
    }];
  });
  if (!exercises.length) return null;

  return {
    name,
    focus: valueRightOf("FOCUS"),
    weekBlock: valueRightOf("WEEK / BLOCK"),
    bodyWeight: valueRightOf("BODY WEIGHT (LB)"),
    notes: valueRightOf("SESSION NOTES"),
    exercises,
  };
}

