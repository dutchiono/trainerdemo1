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
  assert.equal(writes.length,1);
  const on = (day:string) => resolvedNutritionTargets(old,null,[manual,...writes],day,1);
  assert.equal(on("2026-12-24").proteinGrams,200);
  assert.equal(on("2026-12-25").proteinGrams,175);
  assert.equal(on("2026-12-28").proteinGrams,175);
  assert.equal(on("2026-12-24").caloriesTarget,2700);
});
