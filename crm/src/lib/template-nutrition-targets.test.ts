import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyCoachingPlan } from "./daily-coaching";
import { nutritionWeek, resolvedNutritionTargets, type NutritionOverride } from "./template-nutrition-targets";

const row = (patch: Partial<NutritionOverride>): NutritionOverride => ({
  id: "one", category: "NUTRITION_TEMPLATE", targetId: null, scope: "ASSIGNMENT", field: "proteinGrams",
  value: { target: 200, through: "2026-12-31", excluded: ["2026-12-24"] },
  weekNumber: null, action: "SET", effectiveOn: new Date("2026-12-23"), createdAt: new Date("2026-12-20"), revision: 1, ...patch,
});
const defaults = { proteinGrams: 175, caloriesTarget: 2400 };

test("future updates retain the baseline before cutover and on a logged date", () => {
  const resolve = (day: string) => resolvedNutritionTargets(defaults, null, [row({})], day, 1);
  assert.equal(resolve("2026-12-22").proteinGrams, 175);
  assert.equal(resolve("2026-12-23").proteinGrams, 200);
  assert.equal(resolve("2026-12-24").proteinGrams, 175);
  assert.equal(resolve("2026-12-25").proteinGrams, 200);
  assert.equal(resolve("2026-12-25").caloriesTarget, 2400);
  assert.equal(resolve("2027-01-01").proteinGrams, 175);
});

test("ordinary client overrides, personal nutrition, and clearing template defaults", () => {
  const manual = row({id:"manual",category:"NUTRITION",scope:"WEEK",weekNumber:2,effectiveOn:null,value:220,createdAt:new Date("2026-12-01")});
  const shared = row({});
  assert.equal(resolvedNutritionTargets(defaults,null,[shared,manual],"2026-12-25",2).proteinGrams,220);
  assert.equal(resolvedNutritionTargets(defaults,null,[shared,manual],"2026-12-25",1).proteinGrams,200);
  assert.equal(resolvedNutritionTargets(defaults,{coachOverride:true,proteinGrams:205},[shared],"2026-12-25",2).proteinGrams,205);
  const clear = row({id:"clear",createdAt:new Date("2026-12-21"),effectiveOn:new Date("2026-12-28"),value:{target:null,through:"2026-12-31",excluded:[]}});
  assert.equal(resolvedNutritionTargets(defaults,{proteinGrams:110},[clear,shared],"2026-12-27",2).proteinGrams,200);
  assert.equal(resolvedNutritionTargets(defaults,{proteinGrams:110},[clear,shared],"2026-12-28",2).proteinGrams,110);
});

test("non-Monday assignment dates use the same calendar week boundary", () => {
  assert.equal(nutritionWeek("2026-12-23","2026-12-27",0),1);
  assert.equal(nutritionWeek("2026-12-23","2026-12-28",0),2);
});

test("a single personal macro wins while untouched fields inherit, and a reset reveals the current baseline", () => {
  const defaults = { caloriesTarget: 2400, proteinGrams: 231, carbsGrams: 250, fatGrams: 70, waterOunces: 120 };
  const personal = { coachOverride: true, carbsGrams: 160, caloriesTarget: null, proteinGrams: null, fatGrams: null, waterOunces: null };
  const changes = [row({ field: "proteinGrams", value: { target: 197, through: "2026-12-31", excluded: ["2026-12-24"] }}),
    row({ id: "carbs", field: "carbsGrams", value: { target: 265, through: "2026-12-31", excluded: ["2026-12-24"] }})];
  assert.equal(resolvedNutritionTargets(defaults, personal, changes, "2026-12-22", 1).proteinGrams, 231);
  assert.equal(resolvedNutritionTargets(defaults, personal, changes, "2026-12-25", 1).proteinGrams, 197);
  assert.equal(resolvedNutritionTargets(defaults, personal, changes, "2026-12-24", 1).proteinGrams, 231);
  assert.equal(resolvedNutritionTargets(defaults, personal, changes, "2026-12-25", 1).carbsGrams, 160);
  assert.equal(resolvedNutritionTargets(defaults, personal, changes, "2026-12-25", 1, true).carbsGrams, 265);
  assert.equal(resolvedNutritionTargets(defaults, { ...personal, carbsGrams: null, coachOverride: false }, changes, "2026-12-25", 1).carbsGrams, 265);
});

test("partial personal targets use the calculated fallback if no assigned template sets a field", () => {
  const personal = { coachOverride: true, carbsGrams: 0, proteinGrams: null,
    weightLb: 230, heightIn: 69, age: 35, sex: "MALE", activityLevel: "LIGHT", goal: "FAT_LOSS" };
  const values = resolvedNutritionTargets({}, personal, [], "2026-12-25", 1);
  assert.equal(values.carbsGrams, 0);
  assert.equal(values.proteinGrams, 230);
  assert.equal(values.waterOunces, 138);
  assert.equal(resolvedNutritionTargets({}, { coachOverride: false, carbsGrams: 160 }, [], "2026-12-25", 1).carbsGrams, 160);
  assert.equal(resolvedNutritionTargets({ carbsGrams: 250 }, { coachOverride: false, carbsGrams: 160 }, [], "2026-12-25", 1).carbsGrams, 250, "Legacy inherited rows stay inherited");
});

test("legacy personal rows remain personal and calculated fallback applies without a template", () => {
  const saved = { coachOverride: true, caloriesTarget: 2170, proteinGrams: 230, carbsGrams: 160, fatGrams: 68, waterOunces: 138 };
  const template = { caloriesTarget: 2400, proteinGrams: 231, carbsGrams: 250, fatGrams: 70, waterOunces: 120 };
  const { coachOverride, ...expected } = saved;
  assert.deepEqual(resolvedNutritionTargets(template, saved, [], "2026-12-25", 1), expected);
  assert.deepEqual(resolvedNutritionTargets(null, saved, [], "2026-12-25", 1), expected);
  assert.deepEqual(resolvedNutritionTargets(null, { ...saved, coachOverride: false }, [], "2026-12-25", 1), expected);
});

test("Today falls back consistently for a personalized athlete without an assigned program", () => {
  const personal = { coachOverride: true, carbsGrams: 0, proteinGrams: null,
    weightLb: 230, heightIn: 69, age: 35, sex: "MALE", activityLevel: "LIGHT", goal: "FAT_LOSS" };
  const plan = dailyCoachingPlan(null, personal);
  assert.equal(plan.items.find(item => item.key === "metric:carbsGrams")?.target, "0 g");
  assert.equal(plan.items.find(item => item.key === "metric:proteinGrams")?.target, "230 g");
  assert.equal(plan.items.find(item => item.key === "metric:waterOunces")?.target, "138 oz");
  assert.equal(plan.items.length, 5);
});

test("Sunday start is week one through Saturday, then rolls Sunday, while Monday start is week one", () => {
  assert.equal(nutritionWeek("2026-12-20","2026-12-21",0,true),1);
  assert.equal(nutritionWeek("2026-12-21","2026-12-26",0,true),1);
  assert.equal(nutritionWeek("2026-12-21","2026-12-27",0,true),2);
  assert.equal(nutritionWeek("2026-12-20","2026-12-21",0),2);
});

// Included in the existing pilot macro checks without another workflow entry.
import "./historical-nutrition.test";
