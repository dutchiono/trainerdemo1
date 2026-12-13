import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hash, compare } from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
const origin = 'http://127.0.0.1:3121';
const dsn = 'postgresql://qa:qa@127.0.0.1:55461/trainer_walk';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.NEXTAUTH_URL,origin);
assert.equal(process.env.DATABASE_URL,dsn);
assert.equal(process.env.RESEND_API_KEY,'synthetic-not-a-real-key');
const prisma = new PrismaClient({adapter:new PrismaPg(dsn)});
const password = 'synthetic-redaction-initial-password';
const nextPassword = 'synthetic-redaction-new-password';
const marker = 'SYNTHETIC_OPTIONAL_COACHING_BODY';
const failMail = 'fixture-mail-failure@example.test';
const athleteMail = 'fixture-athlete@example.test';
const temp = process.env.RUNNER_TEMP!;
type Jar = Map<string,string>;
async function hit(path:string, status:number, init:RequestInit={}, jar:Jar=new Map(), hidden:string[]=[]) {
  const response = await fetch(origin+path,{redirect:'manual',...init,headers:{...(init.headers || {}),cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}});
  for(const c of response.headers.getSetCookie()){
    const [k,...v] = c.split(';')[0].split('=');
    jar.set(k,v.join('='));
  }
  const raw = await response.text();
  assert.equal(response.status,status,path.split('?')[0]+' returned unexpected status');
  for(const secret of [password,nextPassword,...hidden]) assert(!raw.includes(secret),'response exposed synthetic protected marker');
  return {response, raw};
}
const post = (body:unknown,method='POST') => ({method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
async function login(email:string, portal:string) {
  const jar:Jar = new Map();
  const {raw} = await hit('/api/auth/csrf',200,{},jar);
  await hit('/api/auth/callback/credentials',200,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({csrfToken:JSON.parse(raw).csrfToken,email,password,portal,callbackUrl:origin+'/dashboard',json:'true'})},jar);
  const session = JSON.parse((await hit('/api/auth/session',200,{},jar)).raw);
  assert.equal(session.user.email,email);
  assert(!('passwordHash' in session.user));
  return jar;
}
try {
  assert.equal(await prisma.organization.count(),0);
  const org = await prisma.organization.create({data:{slug:'trainer-jon',name:'Synthetic privacy org'}});
  const other = await prisma.organization.create({data:{slug:'outsider',name:'Synthetic privacy outsider'}});
  const passwordHash = await hash(password,8);
  const user = (email:string,organizationId:string,role:'CLIENT'|'OWNER') =>
    prisma.user.create({data:{email,name:'Synthetic fixture',organizationId,role,passwordHash}});
  const athlete = await user(athleteMail,org.id,'CLIENT');
  const coach = await user('coach@example.test',org.id,'OWNER');
  const outsider = await user('outsider@example.test',other.id,'OWNER');
  await user(failMail,org.id,'CLIENT');
  const client = await prisma.client.create({data:{organizationId:org.id,userId:athlete.id,firstName:'Synthetic',lastName:'Athlete',status:'ACTIVE'}});
  await hit('/api/client-access/request',503,post({email:failMail,purpose:'RESET'}),undefined,[failMail,'SYNTHETIC_MAIL_TRANSPORT_DETAIL']);
  const known = await hit('/api/client-access/request',200,post({email:athleteMail,purpose:'RESET'}),undefined,[athleteMail]);
  const unknown = await hit('/api/client-access/request',200,post({email:'absent@example.test',purpose:'RESET'}));
  assert.equal(known.raw,unknown.raw);
  const link = new URL(readFileSync(join(temp,'privacy-mail-link'),'utf8'));
  assert.equal(link.pathname,'/client/reset');
  assert.equal(link.search,'');
  const token = new URLSearchParams(link.hash.slice(1)).get('token')!;
  assert.match(token,/^[A-Za-z0-9_-]{43}$/);
  const stored = await prisma.clientAccessToken.findFirstOrThrow({where:{email:athleteMail}});
  assert.equal(stored.tokenHash,createHash('sha256').update(token).digest('hex'));
  const page = await hit(link.pathname,200,{},undefined,[token,passwordHash]);
  assert.match(page.response.headers.get('cache-control')||'',/no-store/);
  assert.equal(page.response.headers.get('referrer-policy'),'no-referrer');

  const [a,c,o] = await Promise.all([login(athleteMail,'client'),login(coach.email,'trainer'),login(outsider.email,'trainer')]);
  const url = '/api/check-ins?clientId='+client.id;
  const denied = [marker,token,passwordHash];
  const prefs = (enabled:boolean) => post({enabled},'PUT');
  await hit('/api/privacy/preferences',401,prefs(true),undefined,denied);
  await hit('/api/privacy/preferences',403,prefs(true),c,denied);
  const weekly = {weekOf:'2026-12-07',averageWeight:160,weekReflection:marker,trainingWins:'synthetic',lifeWins:'synthetic',
    habitsSupported:'synthetic',habitsSuppressed:'synthetic',painLevel:2,painReflection:marker,hungerLevel:2,waterOunces:55,totalSleepHours:50,
    selfImage:marker,internalDialogue:'synthetic',directionReflection:'synthetic'};
  const body = post({clientId:client.id,weekly});
  await hit('/api/check-ins',403,body,a,denied);
  const toggle = await hit('/api/privacy/preferences',200,prefs(true),a,denied);
  assert.deepEqual(JSON.parse(toggle.raw),{enabled:true});
  assert.equal(toggle.response.headers.get('cache-control'),'no-store');
  assert.equal(await prisma.checkIn.count(),0);
  await hit('/api/check-ins',201,body,a,[token,passwordHash]);
  assert.equal((await prisma.checkIn.findFirstOrThrow()).weekReflection,marker,'at-app-layer PostgreSQL plaintext');
  const own = await hit(url,200,{},c,[token,passwordHash]);
  assert.equal(JSON.parse(own.raw).history[0].weekReflection,marker);
  await hit(url,401,{},undefined,denied);
  await hit(url,404,{},o,denied);
  await hit('/api/privacy/preferences',200,prefs(false),a,denied);
  await hit('/api/check-ins',403,body,a,denied);
  assert.equal(await prisma.checkIn.count(),1,'revocation blocks new writes, does not erase existing records');
  const audits = await prisma.auditEvent.findMany({where:{organizationId:org.id}});
  assert(!JSON.stringify(audits).includes(marker));
  assert.deepEqual(audits.filter(x=>x.action.startsWith('privacy.')).map(x=>x.metadata),[null,null]);
  const finish = post({token,purpose:'RESET',password:nextPassword});
  await hit('/api/client-access/complete',200,finish,undefined,[token,passwordHash]);
  await hit('/api/client-access/complete',400,finish,undefined,[token,passwordHash]);
  assert.equal(await prisma.clientAccessToken.count(),0);
  const reloaded = await prisma.user.findUniqueOrThrow({where:{id:athlete.id}});
  assert(await compare(nextPassword,reloaded.passwordHash!));
  const log = readFileSync(join(temp,'privacy-app.log'),'utf8');
  assert.match(log,/\[mailer\] send failed/);
  for(const value of [...denied,password,nextPassword,athleteMail,failMail,'SYNTHETIC_MAIL_TRANSPORT_DETAIL'])
    assert(!log.includes(value),'application logs exposed a synthetic protected marker');
  console.log('PASS mock mail, reset digest/no echo/replay, consent/audit, scoped coaching HTTP and plaintext DB, and app log redaction');
} finally {
  await prisma.$disconnect();
}
