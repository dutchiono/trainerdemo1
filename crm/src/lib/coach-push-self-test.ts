import { smallJson, subscriptionInput } from "./reminder-push-policy";

export const testNotificationPayload = '{"type":"trainer-reminder-test"}';
export const testAttemptAction = "coach.notifications.self_test.v1";
export const testCooldownMs = 60 * 60 * 1000;

type Subscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};
export type CoachSelfTestClaim = { id: string } | { code: "in_use" | "rate_limited" | "unavailable" };
type Actor = { id: string; organizationId: string; role: string; email?: string | null };
type Dependencies = {
  allowedOrigin: (request: Request) => boolean;
  authorize: () => Promise<Actor | null>;
  available: () => boolean;
  claim: (actor: Actor, endpoint: string) => Promise<CoachSelfTestClaim>;
  send: (subscription: Subscription, payload: string) => Promise<number>;
  record: (actor: Actor, id: string, outcome: "accepted" | "failed") => Promise<void>;
};

export async function requestCoachPushTest(request: Request, deps: Dependencies) {
  const fail = (status: number, code: string) => ({ status, body: { code } });
  if (!deps.allowedOrigin(request)) return fail(403, "unavailable");
  const actor = await deps.authorize();
  if (!actor || (actor.role !== "OWNER" && actor.role !== "ADMIN")) return fail(403, "unavailable");
  if (!deps.available()) return fail(503, "unavailable");
  const data = subscriptionInput.safeParse(await smallJson(request));
  if (!data.success) return fail(400, "invalid_device");
  let reserved: CoachSelfTestClaim;
  try {
    reserved = await deps.claim(actor, data.data.subscription.endpoint);
  } catch {
    return fail(503, "try_again");
  }
  if ("code" in reserved) return fail(reserved.code === "rate_limited" ? 429 : reserved.code === "in_use" ? 409 : 403, reserved.code);
  let accepted = false;
  try {
    const code = await deps.send(data.data.subscription, testNotificationPayload);
    accepted = code >= 200 && code < 300;
  } catch {
    accepted = false;
  }
  try {
    await deps.record(actor, reserved.id, accepted ? "accepted" : "failed");
  } catch {
    // The send may already have reached the provider. Never ask to retry
    // immediately, and keep the reserved attempt as a durable cooldown.
    return fail(503, "unconfirmed");
  }
  return accepted ? { status: 200, body: { accepted: true } } : fail(502, "not_accepted");
}
