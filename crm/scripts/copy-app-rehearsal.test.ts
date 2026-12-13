import assert from "node:assert/strict";
import {readFile, writeFile, rm} from "node:fs/promises";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import test from "node:test";

const target = "postgresql://fixture:fixture@127.0.0.1:55491/trainer_copy_fixture";
const sheetDir = join(process.cwd(), "src/lib/sheets");

test("real Copy to App preserves precedence and atomically rolls back exercise persistence", {timeout:30000}, async () => {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.DATABASE_URL, target, "refusing a database other than the isolated runner fixture");
  const original = await readFile(join(sheetDir, "sync-workbook.ts"), "utf8");
  const generated = join(sheetDir, "sync-workbook.synthetic-fixture.ts");
  const replaced = new Map([
    ['import "server-only";', '// synthetic Node fixture excludes the Next.js-only sentinel'],
    ['import { readSheetRanges, writeMirrorBatch } from "./google-sheets";',
     'const { readSheetRanges, writeMirrorBatch } = (globalThis as any).copyToAppFixtureIO;'],
    ['import { trainerWorkbook, trainerWorkbookSource } from "./trainer-workbook";',
     'const trainerWorkbook = { id:"fixture-copy", title:"Synthetic Copy", manifestVersion:"fixture" }; const trainerWorkbookSource = { id:"fixture-original" };'],
    ['import { checkSpreadsheetSource } from "./check-source";',
     'const checkSpreadsheetSource = async () => null;'],
  ]);
  let code = original;
  for (const [from,to] of replaced) {
    assert.equal(code.split(from).length, 2, "fixture import boundary changed");
    code = code.replace(from,to);
  }
  const header = ["NO.","EXERCISE","EXERCISE NOTES","VIDEO LINK","FOCUS","ROLE","SUBCATEGORY","CUES","INTENT","DEFAULT REST","DEFAULT INTENSITY","DEFAULT TARGET"];
  const row=(name:string,notes="",cues="")=>[null,name,notes,"","Back","Main","",cues];
  let data: unknown[][] = [];
  let reads = 0;
  const fixtureIO = globalThis as typeof globalThis & {copyToAppFixtureIO?:unknown};
  fixtureIO.copyToAppFixtureIO = {
    readSheetRanges: async (id:string, ranges:string[], mode:string) => {
      reads += 1;
      assert.equal(id,"fixture-copy");
      assert.deepEqual(ranges,["'Exercise Listing'!A1:L1000","'TRAINING PROGRAM - PH1 WK1'!B2:L50"]);
      assert.equal(mode,"FORMATTED_VALUE");
      return [{ values:[[],[],header,...data] },{ values:[
        ["DAY","SESSION FOCUS","MOVEMENT","SETS","REPS","RIR/RPE/WEIGHT","INTENSITY","INTENSITY DESC.","REST","CUES","INTENT"],
        ["","Synthetic","Cue Fallback",3,"10","","Moderate","","60s","Program cue",""]
      ] }];
    },
    writeMirrorBatch: () => assert.fail("this operation must not write any workbook"),
  };
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("external requests are forbidden in this rehearsal");
  const {prisma} = await import("../src/lib/prisma");
  try {
    await writeFile(generated,code,{flag:"wx"});
    const {importCopyToApp} = await import(pathToFileURL(generated).href);
    const organizationId = (await prisma.organization.create({data:{name:"Synthetic Organization", slug:"synthetic-copy-t10"}})).id;
    const otherId = (await prisma.organization.create({data:{name:"Other Synthetic Organization",slug:"synthetic-other-t10"}})).id;
    const mirror = await prisma.externalDataSource.create({data:{organizationId,
      externalId:"fixture-copy", title:"Synthetic Copy", url:"https://example.invalid/copy", manifestVersion:"fixture",sourceRole:"HUMAN_MIRROR"}});
    const seed = (name:string,notes:string,cues:string,org=organizationId) => prisma.exerciseLibraryEntry.create({data:{
      organizationId:org,name,notes,cues,focus:"Back",role:"Main"}});
    const saved=await seed("Keep Fields","App note","App cue");
    const overwrite=await seed("Replace Fields","Original note","Original cue");
    const fallback=await seed("Cue Fallback","App fallback note","App fallback cue");
    const tenant=await seed("Replace Fields","Other note","Other cue",otherId);
    const records=() => prisma.exerciseLibraryEntry.findMany({where:{organizationId},orderBy:{id:"asc"}});
    const before=await records();
    const receipt=()=>prisma.auditEvent.count({where:{organizationId,action:"spreadsheet.imported_copy_to_app"}});
    await prisma.$executeRawUnsafe("ALTER TABLE \"ExerciseLibraryEntry\" ADD CONSTRAINT fixture_refuse_late CHECK (name <> 'Fixture Reject')");
    data=[row("Replace Fields","Should roll back","Should roll back"),row("Fixture Reject","Only synthetic")];
    await assert.rejects(importCopyToApp(organizationId), /fixture_refuse_late|constraint/i);
    assert.deepEqual(await records(),before);
    assert.equal(await receipt(),0);
    assert.equal((await prisma.externalDataSource.findUniqueOrThrow({where:{id:mirror.id}})).lastSyncedAt,null);
    await prisma.$executeRawUnsafe("ALTER TABLE \"ExerciseLibraryEntry\" DROP CONSTRAINT fixture_refuse_late");
    data=[row("Keep Fields"),row("Replace Fields","First duplicate","First cue"),row("Replace Fields","Last listing note","Last listing cue"),
      row("Cue Fallback"),row("Synthetic New","New note","New cue")];
    await importCopyToApp(organizationId);
    const persisted = async (id:string) => {
      const r=await prisma.exerciseLibraryEntry.findUniqueOrThrow({where:{id}});
      return [r.notes,r.cues];
    };
    assert.deepEqual(await persisted(saved.id),["App note","App cue"]);
    assert.deepEqual(await persisted(overwrite.id),["Last listing note","Last listing cue"]);
    assert.deepEqual(await persisted(fallback.id),["App fallback note","Program cue"]);
    assert.deepEqual(await persisted(tenant.id),["Other note","Other cue"]);
    assert.equal((await records()).filter(({name})=>name==="Synthetic New").length,1);
    assert.equal(await receipt(),1);
    assert.equal((await prisma.externalDataSource.findUniqueOrThrow({where:{id:mirror.id}})).status,"IN_SYNC");
    assert.equal(reads,2);
  } finally {
    globalThis.fetch=savedFetch;
    delete fixtureIO.copyToAppFixtureIO;
    await rm(generated,{force:true});
    await prisma.$disconnect();
  }
});
