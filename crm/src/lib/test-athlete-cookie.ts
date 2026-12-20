export const testAthleteCookie = "trainer_test_athlete_v1";
export const testAthleteLifetime = 10 * 60;
type Actor = { id: string; organizationId: string };
const encode = new TextEncoder();
const safeId = /^[A-Za-z0-9_-]{1,128}$/;
function base64url(value: Uint8Array) {
  return btoa(String.fromCharCode(...value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function unbase64(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}
async function key(secret: string) {
  return crypto.subtle.importKey("raw", encode.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["sign","verify"]);
}
export async function sealTestAthlete(actor: Actor, id: string, secret: string, at = Date.now()) {
  if (!secret || ![actor.id, actor.organizationId, id].every(v => safeId.test(v))) throw new Error("Invalid test preview");
  const payload = base64url(encode.encode(JSON.stringify([actor.id, actor.organizationId, id, at + testAthleteLifetime * 1000])));
  const mac = await crypto.subtle.sign("HMAC", await key(secret), encode.encode("trainer-test-athlete-v1:" + payload));
  return payload + "." + base64url(new Uint8Array(mac));
}
export async function readTestAthlete(value: string | undefined, actor: Actor, secret: string | undefined, at = Date.now()) {
  if (!value || !secret || !/^[A-Za-z0-9_-]{1,580}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  try {
    const [payload, signature] = value.split(".");
    if (!await crypto.subtle.verify("HMAC", await key(secret), unbase64(signature), encode.encode("trainer-test-athlete-v1:" + payload))) return null;
    const [userId, org, testId, expires] = JSON.parse(new TextDecoder().decode(unbase64(payload)));
    if (userId !== actor.id || org !== actor.organizationId || !safeId.test(testId) ||
        !Number.isSafeInteger(expires) || expires <= at || expires > at + testAthleteLifetime * 1000) return null;
    return testId as string;
  } catch { return null; }
}
