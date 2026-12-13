import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const [proof] = process.argv.slice(2);
const url = new URL(readFileSync(proof + "/url.txt", "utf8").trim());
assert.equal(url.origin, "https://127.0.0.1:3443");
const [coach, athlete, password] = readFileSync(proof + "/accounts.txt", "utf8").trim().split("\n");
const request = (path, init) => fetch(new URL(path, url), { redirect: "manual", ...init });
assert.match(await (await request("/open")).text(), /Open your workspace/);
const manifest = await (await request("/manifest.webmanifest")).json();
assert.equal(manifest.start_url, "/open");
assert.equal(manifest.display, "standalone");
assert.equal((await request("/api/client-access/request", { method: "POST",
  headers: { "content-type": "application/json" }, body: JSON.stringify({ email: athlete, purpose: "RESET" }) })).status, 503);
for (const [email, portal] of [[coach, "trainer"], [athlete, "client"]]) {
  const cookies = new Map();
  function retain(res) {
    for (const entry of res.headers.getSetCookie()) {
      const part = entry.split(";")[0];
      cookies.set(part.split("=")[0], part);
    }
  }
  const cookie = () => Array.from(cookies.values()).join("; ");
  const csrf = await request("/api/auth/csrf");
  assert.equal(csrf.status, 200);
  retain(csrf);
  const { csrfToken } = await csrf.json();
  const response = await request("/api/auth/callback/credentials", { method: "POST",
    headers: { cookie: cookie(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, email, password, portal,
      callbackUrl: url.origin + "/dashboard", json: "true" }) });
  retain(response);
  assert(response.headers.getSetCookie().some((entry) => entry.includes("__Secure-next-auth.session-token")
    && /;\s*Secure\b/i.test(entry)));
  const session = await request("/api/auth/session", { headers: { cookie: cookie() } });
  assert.equal((await session.json()).user.email, email);
  const launch = await request("/open", { headers: { cookie: cookie() } });
  assert.equal(launch.status, 307);
  assert.equal(new URL(launch.headers.get("location"), url).pathname, "/dashboard");
}
assert.equal((await request("/open", { headers: { origin: "https://unrelated.example.test" } })).status, 403);
console.log("PASS verified HTTPS, secure coach/athlete cookies, installed entry, no outbound reset delivery");
