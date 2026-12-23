import assert from "node:assert/strict";
import test from "node:test";
import { occurrenceSession, workoutSourceDay } from "./workout-occurrence";

test("same template and week has two independent scheduled source days",()=>{
 const old={id:"legacy",sourceDayNumber:null};
 const mon={id:"mon",sourceDayNumber:1};
 assert.equal(workoutSourceDay([1,4]),null);
 assert.equal(workoutSourceDay([1,4],2),null);
 assert.equal(occurrenceSession([old,mon],[1,4],1),mon);
 assert.equal(occurrenceSession([old,mon],[1,4],4),null);
 assert.equal(occurrenceSession([old],[1,4],1),null);
});
test("single-day legacy compatibility is conservative",()=>{
 const old={id:"legacy",sourceDayNumber:null};
 assert.equal(workoutSourceDay([4,4]),4);
 assert.equal(occurrenceSession([old],[4],4),old);
 assert.equal(occurrenceSession([old,{id:"duplicate",sourceDayNumber:null}],[4],4),null);
 assert.equal(occurrenceSession([old,{id:"keyed",sourceDayNumber:4}],[4],4)?.id,"keyed");
});
