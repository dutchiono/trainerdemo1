import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const dsn = "postgresql://qa:qa@127.0.0.1:55464/trainer_workbook_qa";
const app = "http://127.0.0.1:3124";
assert.equal(process.env.DATABASE_URL, dsn);
assert.equal(process.env.NEXTAUTH_URL, app);
const prisma = new PrismaClient({ adapter: new PrismaPg(dsn) });
const sourceId = "synthetic-t10-source", mirrorId = "synthetic-t10-mirror";
const exercise = "Exercise Listing", program = "TRAINING PROGRAM - PH1 WK1";
const header = ["NO.", "EXERCISE", "EXERCISE NOTES", "VIDEO LINK", "FOCUS", "ROLE", "SUBCATEGORY", "CUES", "INTENT", "DEFAULT REST", "DEFAULT INTENSITY", "DEFAULT TARGET"];
const programHead = ["DAY", "SESSION FOCUS", "MOVEMENT", "SETS", "REPS", "", "", "", "", "CUES", "INTENT"];
const files: Record<string, Record<string, (string|number)[][]>> = {
  [sourceId]: { [exercise]: [[],[],header,[45,"A Sample Row","Do not overwrite","https://example.test/demo","Upper","Secondary","", "Do not overwrite"],[9,"Step Up","One duplicate needs no edit","https://example.test/duplicate"],[77,"New Fixture Exercise","New synthetic note",""]], [program]: [programHead, [1,"A","A Sample Row",3,14,"","","","","no overwrite","New intent"]] },
  [mirrorId]: { [exercise]: [[],[],header,[7,"A Sample Row","Existing note","https://example.test/old","Old","=21+1","","Existing cue"],[9,"Step Up","Keep duplicate A"],[10,"Step-Up","Keep duplicate B"]], [program]: [programHead,[1,"A","A Sample Row","=2+2",8,"","","","","Keep program cue"]] },
};
let rejectBatch = true, batchCount = 0, committed = 0;
const violations: string[] = [];
const protocolProof = { oauth: 0, formula: 0, formatted: 0 };
const initialSource = structuredClone(files[sourceId]);
const initialMirror = structuredClone(files[mirrorId]);
const stagingRoot = await mkdtemp(join(tmpdir(), "t10-app-fixture-"));
const fixture = createServer(async (req, res) => {
  function send(status: number, data: unknown) {
    res.writeHead(status, {"Content-Type": "application/json"}).end(JSON.stringify(data));
  }
  try {
    const path = new URL(req.url || "/", "http://127.0.0.1");
    const chunks: Buffer[] = [];
    for await (const chunk of req) { chunks.push(Buffer.from(chunk)); }
    const body = Buffer.concat(chunks).toString();
    if (path.pathname === "/token") {
      assert.equal(req.method, "POST");
      const params = new URLSearchParams(body);
      assert.equal(params.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      const claims = JSON.parse(Buffer.from(params.get("assertion")!.split(".")[1], "base64url").toString());
      assert.equal(claims.iss, "t10-fixture@example.test");
      assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
      protocolProof.oauth++;
      return send(200, {access_token:"test-token-never-forward"});
    }
    const route = /^\/v4\/spreadsheets\/(synthetic-t10-(source|mirror))(?:\/values:(batchGet|batchUpdate))?$/.exec(path.pathname);
    assert(route, "No real workbook, archive, alternate write, or clear route may reach the fixture");
    const id = route[1], operation = route[3];
    assert.equal(req.headers.authorization, "Bearer test-token-never-forward");
    if (!operation) {
      assert.equal(req.method, "GET");
      return send(200, {spreadsheetId:id,properties:{title:"Fixture workbook"},sheets:Object.keys(files[id]).map((title,index)=>({properties:{title,sheetId:index+100,gridProperties:{rowCount:1000,columnCount:26}}}))});
    }
    if (operation === "batchGet") {
      assert.equal(req.method, "GET");
      const mode = path.searchParams.get("valueRenderOption");
      if (mode === "FORMULA" && id === mirrorId) protocolProof.formula++;
      if (mode === "FORMATTED_VALUE" && id === mirrorId) protocolProof.formatted++;
      return send(200, { valueRanges: path.searchParams.getAll("ranges").map(range => {
        const key = range.split("!")[0].replace(/^'|'$/g, "");
        assert(Object.hasOwn(files[id],key));
        return { range, values: files[id][key].map(row=>row.map(v=>mode!=="FORMULA" && typeof v==="string" && v.startsWith("=") ? 4 : v)) };
      }) });
    }
    batchCount++;
    assert.equal(req.method, "POST");
    assert.equal(id, mirrorId);
    const data = JSON.parse(body);
    assert.equal(data.valueInputOption, "RAW");
    assert.equal(data.includeValuesInResponse, false);
    assert(data.data.some((x:{range:string})=>x.range === "'Exercise Listing'!D4"));
    assert(data.data.some((x:{range:string})=>x.range === "'TRAINING PROGRAM - PH1 WK1'!F3"));
    const next = structuredClone(files[id]); // Never publish a partially applied batch.
    for (const item of data.data) {
      const parsed = /^'([^']+)'!([A-L])(\d+)(?::([A-L])(\d+))?$/.exec(item.range);
      assert(parsed && Object.hasOwn(next, parsed[1]));
      const [,tab,start,rr,end=start,rrEnd=rr] = parsed;
      assert.equal(rr, rrEnd);
      assert.equal(item.majorDimension, "ROWS");
      const idx = Number(rr) - (tab === program ? 2 : 1);
      const [values] = item.values;
      const col = start.charCodeAt(0)-(tab === program ? 66 : 65);
      assert(col >= 0);
      assert.equal(values.length, end.charCodeAt(0)-start.charCodeAt(0)+1);
      for (let index=0;index<values.length;index++) {
        const c=col+index;
        assert(!(tab===exercise && ((idx===3 && [0,1,2,5,7].includes(c)) || idx===4 || idx===5)));
        assert(!(tab===program && idx===1 && [3,9].includes(c)));
        (next[tab][idx] ??= [])[c] = values[index];
      }
    }
    if (rejectBatch) return send(400, {error:"SYNTHETIC_PRIVATE_BODY_MUST_NOT_LEAK"});
    files[id] = next;
    committed++;
    return send(200, {});
  } catch (e) {
    violations.push(e instanceof Error ? e.message : "fixture error");
    send(500, {error:"fixture rejected unexpected call"});
  }
});
fixture.listen(0, "127.0.0.1");
await once(fixture,"listening");
const addr = fixture.address();
assert(addr && typeof addr !== "string");
// Preloaded only in the synthetic app process. It intercepts exact Google origins and maps them
// to a local fixture, declines all other network fetches, and refuses redirects.
const preload = join(stagingRoot,"local-google-fixture.mjs");
await writeFile(preload, [
  "const fetchReal=globalThis.fetch;",
  "globalThis.fetch=(input, init={})=>{",
  "const u=new URL(typeof input==='string'||input instanceof URL ? input : input.url);",
  "if ((u.origin==='https://oauth2.googleapis.com'&&u.pathname==='/token') || u.origin==='https://sheets.googleapis.com')",
  "  return fetchReal('http://127.0.0.1:"+addr.port+"'+u.pathname+u.search,{...init,redirect:'error'});",
  "if (u.hostname==='127.0.0.1') return fetchReal(input,{...init,redirect:'error'});",
  "throw new Error('disposable fixture disallows network fetch');",
  "};",
].join("\n"),{mode:0o600});
const {privateKey} = generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{format:"pem",type:"pkcs8"},publicKeyEncoding:{format:"pem",type:"spki"}});
const child = spawn(process.execPath,["--import",preload,"./node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3124"],{
  env:{ PATH:process.env.PATH,HOME:stagingRoot,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",DATABASE_URL:dsn,NEXTAUTH_URL:app,NEXTAUTH_SECRET:"only-a-synthetic-local-fixture-auth-key",TRAINER_SIGNUP_MODE:"invite-only",
    GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"t10-fixture@example.test",private_key:privateKey}) },
  stdio:"ignore"
});
try {
  assert.equal(await prisma.organization.count(),0,"Use a fresh synthetic database");
  const organization = await prisma.organization.create({data:{slug:"t10-fixture",name:"Trainer workbook synthetic"}});
  const password = "Synthetic-workbook-QA-only-13!";
  const email = "owner-t10@example.test";
  const owner = await prisma.user.create({data:{email,name:"Synthetic Owner",organizationId:organization.id,role:"OWNER",passwordHash:await hash(password,8)}});
  for (const [externalId, sourceRole] of [[sourceId,"SOURCE"],[mirrorId,"HUMAN_MIRROR"]]) {
    await prisma.externalDataSource.create({data:{organizationId:organization.id,externalId,sourceRole,manifestVersion:"synthetic-t10-v1",title:externalId,url:"https://example.test/"+externalId}});
  }
  for (let attempt=0;attempt<40;attempt++) {
    if (child.exitCode!==null) throw new Error("test app exited");
    if ((await fetch(app+"/api/auth/providers").catch(()=>null))?.ok) break;
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  const cookie = new Map<string,string>();
  async function request(path:string, options:RequestInit={}) {
    const headers=new Headers(options.headers);
    headers.set("cookie",[...cookie.values()].join("; "));
    const response=await fetch(app+path,{...options,redirect:"manual",headers});
    for (const c of response.headers.getSetCookie()) {
      const pair=c.split(";")[0];
      cookie.set(pair.split("=")[0],pair);
    }
    return response;
  }
  const sync = (action:string) => request("/api/data-sync/sync",{method:"POST",headers:{"Content-Type":"application/json",origin:app},body:JSON.stringify({action})});
  assert.equal((await sync("sync_main_to_copy_and_app")).status,403);
  assert.equal(protocolProof.oauth,0);
  const csrf = await (await request("/api/auth/csrf")).json();
  assert(csrf.csrfToken,"CSRF token missing");
  await request("/api/auth/callback/credentials",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({csrfToken:csrf.csrfToken,email,password,portal:"trainer",callbackUrl:app+"/data-sync",json:"true"})});
  const session = await (await request("/api/auth/session")).json();
  assert.equal(session.user.id,owner.id);
  const ui=await request("/data-sync");
  assert.equal(ui.status,200);
  assert((await ui.text()).includes("Spreadsheet sync"));

  const rejected = await sync("sync_main_to_copy_and_app");
  assert.equal(rejected.status,502);
  assert.match((await rejected.json()).error,/HTTP 400/);
  assert.equal(batchCount,1);
  assert.equal(committed,0);
  assert.deepEqual(files[mirrorId],initialMirror);
  assert.deepEqual(files[sourceId],initialSource);
  assert.equal(await prisma.exerciseLibraryEntry.count(),0);
  assert.equal(await prisma.auditEvent.count({where:{action:"spreadsheet.synced_main_to_copy"}}),0);

  rejectBatch=false;
  const accepted=await sync("sync_main_to_copy_and_app");
  const report=await accepted.json();
  assert.equal(accepted.status,200,JSON.stringify(report));
  assert.equal(report.ok,true);
  assert.equal(batchCount,2);
  assert.equal(committed,1);
  const [,,, row, dup1, dup2, appended]=files[mirrorId][exercise];
  assert.equal(row[0],7); assert.equal(row[1],"A Sample Row"); assert.equal(row[2],"Existing note");
  assert.equal(row[3],"https://example.test/demo"); assert.equal(row[5],"=21+1"); assert.equal(row[7],"Existing cue");
  assert.deepEqual([dup1,dup2],initialMirror[exercise].slice(4,6));
  assert.equal(appended[1],"New Fixture Exercise");
  assert.equal(files[mirrorId][program][1][3],"=2+2");
  assert.equal(files[mirrorId][program][1][4],14);
  assert.equal(files[mirrorId][program][1][9],"Keep program cue");
  assert.deepEqual(files[sourceId],initialSource);
  const copied=await prisma.exerciseLibraryEntry.findFirstOrThrow({where:{organizationId:organization.id,name:"A Sample Row"}});
  assert.equal(copied.notes,"Existing note"); assert.equal(copied.cues,"Existing cue");
  assert.equal(await prisma.auditEvent.count({where:{action:"spreadsheet.synced_main_to_copy"}}),1);
  assert(protocolProof.oauth>0 && protocolProof.formula>=4 && protocolProof.formatted>=1);
  assert.deepEqual(violations,[]);
  console.log("PASS: signed-in coach opened Data Sync; app sent one RAW batch; rejection preserved both worksheets and SQL; a valid batch preserved Notes/Cues, formulas, row IDs, and duplicates and imported the resulting mirror into disposable Postgres.");
} finally {
  if (child.exitCode===null && child.signalCode===null){child.kill(); await once(child,"close");}
  await new Promise<void>((resolve,reject)=>fixture.close(error=>error?reject(error):resolve()));
  await prisma.$disconnect();
  await rm(stagingRoot,{recursive:true,force:true});
}
