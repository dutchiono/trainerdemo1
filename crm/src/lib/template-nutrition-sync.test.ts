import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { applyTemplateNutrition, planTemplateNutrition } from "./template-nutrition-sync";
import { resolvedNutritionTargets, type NutritionOverride } from "./template-nutrition-targets";

test("plans and writes only one linked assignment's future unlogged inherited target", async () => {
  const writes: NutritionOverride[] = [];
  const manual: NutritionOverride = {
    id:"custom",category:"NUTRITION",targetId:null,field:"caloriesTarget",value:2700,
    action:"SET",scope:"ASSIGNMENT",weekNumber:null,effectiveOn:null,revision:1,createdAt:new Date("2026-12-15"),
  };
  const tx = {
    programAssignmentOverride: {
      async findMany(args: {where: {programAssignmentId: string}}) { assert.equal(args.where.programAssignmentId,"a"); return [manual]; },
      async createMany(args: {data: NutritionOverride[]}) { writes.push(...args.data.map(row=>({...row,id:"shared",targetId:null,weekNumber:null,action:"SET",createdAt:new Date("2026-12-21")}))); return {count: args.data.length}; },
    },
    nutritionPlan: { async findUnique() { return null; } },
    dailyCoachingLog: { async findMany() { return [{dayKey: "2026-12-25",itemKey: "metric:proteinGrams"}]; } },
  } as unknown as Prisma.TransactionClient;
  const old = { proteinGrams: 175, caloriesTarget: 2400 };
  const preview = await planTemplateNutrition(tx, {assignmentId:"a",clientId:"alice", startsOn:new Date("2026-12-23"),endsOn:null,durationWeeks:1,weekOffset:0,fromDate:"2026-12-24",frozen:old,previous:old,next:{proteinGrams:200,caloriesTarget:2500}});
  assert.equal(writes.length,0);
  assert.deepEqual(preview.changes.map(change=>change.dates), [["2026-12-24","2026-12-26","2026-12-27"]]);
  assert.deepEqual(preview.skips.map(skip=>skip.count),[4,1]);
  assert.equal(await applyTemplateNutrition(tx,{assignmentId:"a",actorId:"coach",rows:preview.rows}),3);
  assert.equal(writes.length,2); // Includes hidden template baseline below a specific override.
  const on = (day:string) => resolvedNutritionTargets(old,null,[manual,...writes],day,1);
  assert.equal(on("2026-12-24").proteinGrams,200);
  assert.equal(on("2026-12-25").proteinGrams,175);
  assert.equal(on("2026-12-28").proteinGrams,175);
  assert.equal(on("2026-12-24").caloriesTarget,2700);
  assert.equal(resolvedNutritionTargets(old, null, writes, "2026-12-24", 1).caloriesTarget, 2500, "Reset exposes latest template baseline");
});

test("a custom-only field still advances the underlying template while its applied count remains zero", async () => {
  const personal = { coachOverride: true, carbsGrams: 160, proteinGrams: null };
  const tx = {
    programAssignmentOverride: { async findMany() { return []; } },
    nutritionPlan: { async findUnique() { return personal; } },
    dailyCoachingLog: { async findMany() { return [{dayKey: "2026-12-25", itemKey: "metric:carbsGrams"}]; } },
  } as unknown as Prisma.TransactionClient;
  const args = { assignmentId:"a", clientId:"alice", startsOn:new Date("2026-12-23"), endsOn:null, durationWeeks:1, weekOffset:0, fromDate:"2026-12-24",
    frozen:{carbsGrams:250}, previous:{carbsGrams:250}, next:{carbsGrams:265} };
  const plan = await planTemplateNutrition(tx, args);
  assert.equal(plan.changes.length,0);
  assert.equal(plan.rows.length,1);
  assert.equal(plan.rows[0].count,0);
  assert.deepEqual(plan.rows[0].value.excluded, ["2026-12-25"]);
  assert.equal(plan.rows[0].value.target,265);
});
