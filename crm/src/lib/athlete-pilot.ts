import { tokenHash } from "@/lib/client-access";

export const pilotInviteCodePattern = /^[A-Za-z0-9_-]{43}$/;
export const pilotInviteLifetimeMs = 24 * 60 * 60 * 1000;

// Keep the existing default outside the pilot; treat a set, unknown mode as
// closed rather than accidentally enabling public account creation.
export function requiresAthleteInvite(mode = process.env.TRAINER_SIGNUP_MODE) {
  return mode !== undefined && mode !== "open";
}

export function pilotInviteHash(code: string) {
  // Reuse the access-token table without accepting old SIGNUP email tokens
  // or allowing a pilot invite to act as an old verification or reset link.
  return tokenHash("trainer-pilot-invite:v1:" + code);
}

export const pilotInviteAcceptedAction = "athlete.pilot_invite.accepted";
export function mayActivatePilotLead(role: string) {
  return role === "OWNER" || role === "ADMIN";
}
