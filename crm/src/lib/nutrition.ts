export type MacroInput = {
  weightLb: number;
  heightIn: number;
  age: number;
  sex: "MALE" | "FEMALE";
  activityLevel: "SEDENTARY" | "LIGHT" | "MODERATE" | "HIGH";
  goal: "FAT_LOSS" | "RECOMP" | "MAINTENANCE" | "STRENGTH_GAIN";
};

export type MacroOutput = {
  bmr: number;
  tdee: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  water: number;
};

const ACTIVITY: Record<MacroInput["activityLevel"], number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  HIGH: 1.725,
};

const GOAL_ADJUST: Record<MacroInput["goal"], number> = {
  FAT_LOSS: 0.8,
  RECOMP: 0.95,
  MAINTENANCE: 1,
  STRENGTH_GAIN: 1.1,
};

const PROTEIN_PER_LB: Record<MacroInput["goal"], number> = {
  FAT_LOSS: 1.0,
  RECOMP: 1.0,
  MAINTENANCE: 0.8,
  STRENGTH_GAIN: 0.9,
};

export const GOAL_LABEL: Record<MacroInput["goal"], string> = {
  FAT_LOSS: "Fat loss",
  RECOMP: "Recomposition",
  MAINTENANCE: "Maintenance",
  STRENGTH_GAIN: "Strength gain",
};

export const ACTIVITY_LABEL: Record<MacroInput["activityLevel"], string> = {
  SEDENTARY: "Mostly seated",
  LIGHT: "Light, 1 to 3 days",
  MODERATE: "Moderate, 3 to 5 days",
  HIGH: "High, 6 to 7 days",
};

/** Mifflin-St Jeor energy estimate with protein-first macro split. */
export function calculateMacros(input: MacroInput): MacroOutput {
  const kg = input.weightLb * 0.45359237;
  const cm = input.heightIn * 2.54;
  const bmr = 10 * kg + 6.25 * cm - 5 * input.age + (input.sex === "MALE" ? 5 : -161);
  const tdee = bmr * ACTIVITY[input.activityLevel];
  const calories = Math.round((tdee * GOAL_ADJUST[input.goal]) / 10) * 10;

  const protein = Math.round(input.weightLb * PROTEIN_PER_LB[input.goal]);
  const fat = Math.round((calories * 0.28) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  const water = Math.round(input.weightLb * 0.6);

  return { bmr: Math.round(bmr), tdee: Math.round(tdee), calories, protein, carbs, fat, water };
}
