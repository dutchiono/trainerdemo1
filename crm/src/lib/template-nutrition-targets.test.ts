import assert from "node:assert/strict";
import { test } from "node:test";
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
