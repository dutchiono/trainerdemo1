import assert from "node:assert/strict";
import { test } from "node:test";
import { nutritionTargetsForHistoricalDay, personalNutritionOnDay } from "./historical-nutrition";
import type { NutritionOverride } from "./template-nutrition-targets";

// New York local midnight in December is 05:00Z.
const localDay = (date: Date) => shifted(date).toISOString().slice(0,10);
const shifted = (date: Date) => new Date(date.getTime() - 5*3600*1000);
const createdAt = new Date("2026-12-18T20:00:00Z");
const current = { createdAt,updatedAt:new Date("2026-12-23T12:00:00Z"),coachOverride:true,carbsGrams:160,proteinGrams:null };
const previous = { id:"past",createdAt:new Date("2026-12-20T15:00:00Z"),coachOverride:true,carbsGrams:250,proteinGrams:null };
const next = { id:"next",createdAt:new Date("2026-12-23T04:30:00Z"),coachOverride:true,carbsGrams:220,proteinGrams:null };
const baseline = { defaults:{ carbsGrams:205,proteinGrams:161 }, current,revisions:[previous,next], overrides:[] as NutritionOverride[],
  logs:[], today:"2026-12-23", week:1, localDay };

test("past personal targets use latest revision in organization-local day, not UTC",()=>{
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,day:"2026-12-21"}).carbsGrams,250);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,day:"2026-12-22"}).carbsGrams,220);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,day:"2026-12-23"}).carbsGrams,160);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,day:"2026-12-24"}).carbsGrams,160);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,day:"2026-12-21"}).proteinGrams,161);
});

test("past logged target wins even when revision changed that day; today's earlier log never masks today's new target",()=>{
  const logs = [
    { dayKey:"2026-12-21",itemKey:"metric:carbsGrams",target:"245 g" },
    { dayKey:"2026-12-21",itemKey:"metric:carbsGrams",target:"249 g" },
    { dayKey:"2026-12-23",itemKey:"metric:carbsGrams",target:"250 g" },
  ];
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,logs,day:"2026-12-21"}).carbsGrams,245);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,logs,day:"2026-12-23"}).carbsGrams,160);
});

test("missing or contradictory prior revisions are unknown, while explicit logs remain evidence",()=>{
  const logs=[{dayKey:"2026-12-21",itemKey:"metric:carbsGrams",target:"250 g"}];
  const a=nutritionTargetsForHistoricalDay({...baseline,revisions:[],logs,day:"2026-12-21"});
  assert.equal(a.carbsGrams,250);
  assert.equal(a.proteinGrams,undefined);
  assert.equal(personalNutritionOnDay({...baseline,day:"2026-12-21",revisions:[previous,{...previous,id:"ambiguous",carbsGrams:240}]}).known,false);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,revisions:[],day:"2026-12-21",current:{...current,createdAt:new Date("2026-12-23T12:00:00Z")}}).carbsGrams,205);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,revisions:[],day:"2026-12-21",current:{...current,updatedAt:createdAt}}).carbsGrams,160);
});

test("past manual targets respect date of undated edit, shared targets and current program precedence remain intact",()=>{
  const later: NutritionOverride={ id:"manual",category:"NUTRITION",field:"carbsGrams",targetId:null,value:180,action:"SET",
    scope:"ASSIGNMENT",weekNumber:null,effectiveOn:null,createdAt:new Date("2026-12-23T12:00:00Z"),revision:1 };
  const shared: NutritionOverride={ ...later,id:"shared",category:"NUTRITION_TEMPLATE",field:"proteinGrams",value:{target:170,through:"2026-12-30",excluded:[]},effectiveOn:new Date("2026-12-24T12:00:00Z") };
  const overrides=[later,shared];
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,overrides,day:"2026-12-21"}).carbsGrams,250);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,overrides,day:"2026-12-23"}).carbsGrams,180);
  assert.equal(nutritionTargetsForHistoricalDay({...baseline,overrides,day:"2026-12-24"}).proteinGrams,170);
});
