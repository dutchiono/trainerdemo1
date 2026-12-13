import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readFileSync, statSync, lstatSync, realpathSync } from "node:fs";
import { parseEnv } from "node:util";

const base = "/srv/miono/trainer-stage-native";
const port = "3016";
const origin = "https://delocotraining-staging.miono.live";
const allow = ["DATABASE_URL", "TRAINER_SIGNUP_MODE", "NEXTAUTH_URL", "NEXTAUTH_SECRET"];

export function runtimeEnv(input) {
  const blocked = /(?:^|_)(SMTP|RESEND|SENDGRID|MAILGUN|POSTMARK|MAILERSEND|STRIPE|GOOGLE|SES)(?:_|$)|^(EMAIL_SERVER|EMAIL_API_KEY|MAIL_API_KEY|MAIL_URL|MAIL_HOST|MAIL_PASSWORD|MAIL_USER)$/;
  if (Object.entries(input).some(([key, value]) => blocked.test(key) && value?.trim())) {
    throw Error("External integrations are forbidden in the dedicated staging runtime");
  }
  if (input.TRAINER_SIGNUP_MODE !== "invite-only" || input.NEXTAUTH_URL !== origin ||
      typeof input.NEXTAUTH_SECRET !== "string" || input.NEXTAUTH_SECRET.length < 24) {
    throw Error("Staging safety settings are incomplete");
  }
  let target;
  try { target = new URL(input.DATABASE_URL); } catch { throw Error("Invalid disposable database target"); }
  if (target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1" ||
      target.port !== "5432" || target.pathname !== "/trainer_pilot_06574e" ||
      target.username !== "trainer_stage_runtime" || !target.password ||
      target.hash || (target.search && target.search !== "?schema=public")) {
    throw Error("Only the dedicated loopback staging database is supported");
  }
  return Object.fromEntries([
    ...allow.map(key => [key, input[key]]),
    ["PATH", "/usr/bin:/bin"], ["HOME", "/nonexistent"], ["NODE_ENV", "production"],
    ["NEXT_TELEMETRY_DISABLED", "1"]
  ]);
}

function selfTest() {
  const config = { TRAINER_SIGNUP_MODE: "invite-only", NEXTAUTH_URL: origin,
    NEXTAUTH_SECRET: "fixture-only-secret-not-production",
    DATABASE_URL: "postgresql://trainer_stage_runtime:fixture@127.0.0.1:5432/trainer_pilot_06574e?schema=public",
    UNRELATED_VALUE: "must not be inherited" };
  const good = runtimeEnv(config);
  assert.equal(good.DATABASE_URL, config.DATABASE_URL);
  assert.ok(!("UNRELATED_VALUE" in good));
  for (const override of [
    { DATABASE_URL: config.DATABASE_URL.replace("5432", "35432") },
    { DATABASE_URL: config.DATABASE_URL.replace("127.0.0.1", "examples.test") },
    { DATABASE_URL: config.DATABASE_URL.replace("trainer_stage_runtime", "miono") },
    { DATABASE_URL: config.DATABASE_URL.replace("trainer_pilot_06574e", "trainer") },
    { DATABASE_URL: config.DATABASE_URL + "&options=wrong" },
    { NEXTAUTH_URL: "https://delocotraining.miono.live" },
    { GOOGLE_SERVICE_ACCOUNT_JSON_BASE64: "synthetic" },
    { STRIPE_SECRET_KEY: "synthetic" },
    { EMAIL_SERVER: "synthetic" },
    { TRAINER_SIGNUP_MODE: "open" },
  ]) assert.throws(() => runtimeEnv({ ...config, ...override }));
  console.log("PASS: rehearsal allowlist and ten negative boundaries");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 3 && process.argv[2] === "--self-test") selfTest();
  else {
    try {
      const credential = process.argv[2];
      if (process.argv.length !== 3 || !credential || credential !== process.env.CREDENTIALS_DIRECTORY + "/trainer.env" || statSync(credential).size > 16384) {
        throw Error("Expected only the systemd-managed rehearsal credential");
      }
      const configured = runtimeEnv(parseEnv(readFileSync(credential, "utf8")));
      const current = base + "/current";
      const release = realpathSync(current);
      const dir = statSync(release);
      if (!lstatSync(current).isSymbolicLink() ||
          !/^t[0-9]+-[a-f0-9]{40}-inactive-nodb$/.test(release.slice((base + "/releases/").length)) ||
          !release.startsWith(base + "/releases/") || !dir.isDirectory() || dir.uid !== 0 || (dir.mode & 0o022)) {
        throw Error("Expected a pinned, root-managed, immutable staging release");
      }
      const child = spawn("/usr/bin/node",
        ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port],
        { cwd: release, env: configured, stdio: "inherit" });
      child.once("error", () => { console.error("Rehearsal process failed to spawn"); process.exitCode = 1; });
      child.once("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
    } catch (error) { console.error("Rehearsal rejected its configuration"); process.exitCode = 1; }
  }
}
