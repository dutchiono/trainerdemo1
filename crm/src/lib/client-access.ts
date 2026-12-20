import { createHash, randomBytes } from "node:crypto";
export const accessLifetimeMs = 30 * 60 * 1000;
export const accessCooldownMs = 60 * 1000;
export const organizationSlug = "trainer-jon";
export function accessToken() { return randomBytes(32).toString("base64url"); }
export function tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
export function validPassword(password: string) { return password.length >= 12 && Buffer.byteLength(password, "utf8") <= 72; }
export function accessLink(origin: string, purpose: "SIGNUP" | "RESET", token: string) {
  const url = new URL(purpose === "SIGNUP" ? "/client/verify" : "/client/reset", origin);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}
export function clientAccessOrigin() {
  try {
    const url = new URL(process.env.APP_URL || process.env.NEXTAUTH_URL || "");
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) ? url.origin : null;
  } catch { return null; }
}

export function pilotInviteLink(origin: string, token: string) {
  const url = new URL("/client/register", origin);
  url.hash = new URLSearchParams({ invite: token }).toString();
  return url.toString();
}
