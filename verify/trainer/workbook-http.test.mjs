// Disposable workbook transport fixture. Node.js 22 and the lockfile-installed CRM dev dependencies; no Google credentials.
// Run from repo root: node --import ./crm/node_modules/tsx/dist/loader.mjs --test verify/trainer/workbook-http.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
const mod = await import("../../crm/src/lib/sheets/atomic-mirror.ts");
const { guardMirrorDestination, planExerciseWrites, planProgramWrites, submitMirrorBatch } = mod.default ?? mod;

const exercise = "Exercise Listing";
const program = "TRAINING PROGRAM - PH1 WK1";
const header = ["NO. ", "EXERCISE", "EXERCISE NOTES", "VIDEO LINK", "FOCUS", "ROLE", "SUBCATEGORY", "CUES", "INTENT", "DEFAULT REST", "DEFAULT INTENSITY", "DEFAULT TARGET"];
const programHeader = ["DAY", "SESSION FOCUS", "MOVEMENT", "SETS", "REPS", "", "", "", "", "CUES", "INTENT"];
const fixture = {
  [exercise]: [["Keep header"], [], header,
    [7, "Synthetic Row", "Existing note", "old URL", "", "=FORMULA()", "", "Existing cue"],
    [9, "Step Up", "First duplicate"], [10, "Step-Up", "Second duplicate"], [],
    [12, "No extra content", "", "", "", "", "", ""]],
  [program]: [[], ["", ...programHeader], ["", 1, "A", "Synthetic Row", "=2+3", 8, "", "", "", "", "Keep program cue"]],
};
const formulaCells = new Set([exercise+"!F4", program+"!E3"]);
const normalize = s => s.toLowerCase().replaceAll("-", " ").trim();

test("exact mirror writer across HTTP: invalid mixed batch is byte-identical; valid batch preserves identities and formulas; lost response never replays", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trainer-mirror-http-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const mirror = join(folder, "mirror.json");
  const source = join(folder, "source.json");
  const archive = join(folder, "archive.json");
  const original = JSON.stringify({ sheets: fixture, formulas: [...formulaCells] })+"\n";
  await Promise.all([mirror,source,archive].map(path => writeFile(path, original, { mode: 0o600 })));
  assert.equal(await readFile(archive,"utf8"), await readFile(mirror,"utf8"));
  const requests = [];
  let drop = false, priorToInvalid = 0, commits = 0;
  const path = "/v4/spreadsheets/fake-mirror/values:batchUpdate";
  const srv = createServer(async (req, res) => {
    try {
      requests.push([req.method, req.url]);
      if (req.url !== path || req.method !== "POST" || req.headers.authorization !== "Bearer disposable-fixture")
        return res.writeHead(403).end();
      const chunks=[]; for await (const chunk of req) chunks.push(chunk);
      const incoming = JSON.parse(Buffer.concat(chunks));
      assert.equal(incoming.valueInputOption, "RAW");
      assert.equal(incoming.includeValuesInResponse, false);
      const candidate = JSON.parse(await readFile(mirror,"utf8"));
      let staged = 0;
      for (const item of incoming.data) {
        const p = /^'([^']+)'!([A-L])(\d+)(?::([A-L])(\d+))?$/.exec(item.range);
        if (!p || !candidate.sheets[p[1]]) {
          priorToInvalid = staged;
          return res.writeHead(400).end("synthetic error details must not leak");
        }
        const [, tab, startCol, rowNum, endCol = startCol, endRow = rowNum] = p;
        assert.equal(rowNum,endRow);
        const row=Number(rowNum)-1, col=startCol.charCodeAt(0)-65;
        assert.equal(item.majorDimension, "ROWS");
        assert.equal(item.values.length, 1);
        assert.equal(item.values[0].length, endCol.charCodeAt(0)-65-col+1);
        const grid=candidate.sheets[tab];
        while(grid.length<=row) grid.push([]);
        for (let j=0;j<item.values[0].length;j++) {
          const address=tab+"!"+String.fromCharCode(65+col+j)+rowNum;
          assert(!formulaCells.has(address),"writer attempted to replace a formula");
          grid[row][col+j]=item.values[0][j]; // RAW does not add a formula cell.
        }
        staged += 1;
      }
      const next = join(folder,"next.json");
      await writeFile(next,JSON.stringify(candidate)+"\n",{mode:0o600});
      await rename(next,mirror);
      commits+=1;
      if (drop) return res.destroy();
      res.writeHead(200,{"Content-Type":"application/json"}).end("{}");
    } catch { res.writeHead(500).end("fixture assertion failed"); }
  });
  await new Promise((ok,fail) => {srv.once("error",fail);srv.listen(0,"127.0.0.1",ok);});
  t.after(() => new Promise(ok=>srv.close(ok)));
  const transport = (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin,"https://sheets.googleapis.com");
    return fetch("http://127.0.0.1:"+srv.address().port+target.pathname,options);
  };
  const exercises = planExerciseWrites(fixture[exercise], [
    [70,"Synthetic Row","No overwrite","new URL","Pull","No formula overwrite","","No cue overwrite"],
    [90,"Step-Up","Ambiguous cannot overwrite"],
    [null,"New synthetic","=RAW literal","","","","","New cue"],
  ], normalize);
  assert.equal(exercises.skippedAmbiguous,1);
  const programs = planProgramWrites(fixture[program].slice(1).map(row=>row.slice(1)),
    [programHeader,[1,"A","Synthetic Row",6,12,"","","","","No cue overwrite","New intent"]]);
  const plan = [...exercises.writes,...programs];
  assert.throws(() => guardMirrorDestination("fake-source",["fake-source"]),/separate/);
  await assert.rejects(submitMirrorBatch("fake-source",["fake-source"],plan,"disposable-fixture",transport),/separate/);
  assert.deepEqual(requests, []);
  await assert.rejects(submitMirrorBatch("fake-mirror",["fake-source"],[
    ...plan, {range:"'Absolutely Absent'!A5",majorDimension:"ROWS",values:[["invalid"]]},
  ],"disposable-fixture",transport), e => /HTTP 400/.test(e.message) && !e.message.includes("synthetic error details"));
  assert(priorToInvalid>1,"invalid range came after multiple valid changes");
  assert.equal(await readFile(mirror,"utf8"),original);
  assert.equal(commits,0);
  await submitMirrorBatch("fake-mirror",["fake-source"],plan,"disposable-fixture",transport);
  const after=JSON.parse(await readFile(mirror,"utf8"));
  const expect=structuredClone(fixture);
  expect[exercise][3][3]="new URL"; expect[exercise][3][4]="Pull";
  expect[exercise].push([13,"New synthetic","=RAW literal","","","","","New cue","","","",""]);
  expect[program][2][5]=12;expect[program][2][11]="New intent";
  assert.deepEqual(after,{sheets:JSON.parse(JSON.stringify(expect)),formulas:[...formulaCells]});
  assert.equal(commits,1);
  drop=true;
  await assert.rejects(submitMirrorBatch("fake-mirror",["fake-source"],[
    {range:"'Exercise Listing'!D4",majorDimension:"ROWS",values:[["committed before transport dropped"]]},
  ],"disposable-fixture",transport));
  assert.equal(commits,2);
  assert.equal(JSON.parse(await readFile(mirror,"utf8")).sheets[exercise][3][3],
    "committed before transport dropped");
  assert.equal(await readFile(archive,"utf8"),original);
  assert.equal(await readFile(source,"utf8"),original);
  assert.deepEqual(requests,Array.from({length:3},()=>["POST",path]),"no clear, fallback, or retry");
});
