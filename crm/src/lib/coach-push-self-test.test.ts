import assert from "node:assert/strict";
import { test } from "node:test";
import { requestCoachPushTest, testNotificationPayload } from "./coach-push-self-test";

const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/fixture",
  keys: { p256dh: "B" + "A".repeat(86), auth: "B".repeat(22) },
};
const actor = { id: "owner", organizationId: "trainer", role: "OWNER" };
const input = (body: unknown = { subscription, timeZone: "America/New_York" }) =>
  new Request("https://trainer.example/api/test-accounts/push-self-test", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
function fixtures(overrides: Partial<Parameters<typeof requestCoachPushTest>[1]> = {}) {
  const actions: unknown[] = [];
  const dependencies: Parameters<typeof requestCoachPushTest>[1] = {
    allowedOrigin: () => true,
    authorize: async () => actor,
    available: () => true,
    claim: async (staff, endpoint) => { actions.push(["claim", staff.id, endpoint]); return { id: "audit-1" }; },
    send: async (device, payload) => { actions.push(["push", device.endpoint, payload]); return 201; },
    record: async (staff, id, status) => { actions.push(["record", staff.organizationId, id, status]); },
    ...overrides,
  };
  return { actions, dependencies };
}

test("self-test rejects cross-origin, anonymous and non-admin requests without touching the provider", async () => {
  for (const override of [
    { allowedOrigin: () => false },
    { authorize: async () => null },
    { authorize: async () => ({ ...actor, role: "CLIENT" }) },
    { authorize: async () => ({ ...actor, role: "TRAINER" }) },
  ]) {
    const { actions, dependencies } = fixtures(override);
    assert.equal((await requestCoachPushTest(input(), dependencies)).status, 403);
    assert.deepEqual(actions, []);
  }
});

test("self-test never sends to invalid, enrolled, or rate-limited devices", async () => {
  const { actions, dependencies } = fixtures();
  assert.equal((await requestCoachPushTest(input({ subscription: { ...subscription, endpoint: "https://example.test/push" }, timeZone: "UTC" }), dependencies)).status, 400);
  assert.deepEqual(actions, []);
  for (const [code, status] of [["in_use", 409], ["rate_limited", 429]] as const) {
    const blocked = fixtures({ claim: async () => ({ code }) });
    assert.equal((await requestCoachPushTest(input(), blocked.dependencies)).status, status);
    assert.deepEqual(blocked.actions, []);
  }
});

test("test acceptance records a fixed distinct payload, never participant data", async () => {
  const { actions, dependencies } = fixtures();
  assert.deepEqual(await requestCoachPushTest(input(), dependencies), { status: 200, body: { accepted: true } });
  assert.deepEqual(actions, [
    ["claim", actor.id, subscription.endpoint],
    ["push", subscription.endpoint, testNotificationPayload],
    ["record", actor.organizationId, "audit-1", "accepted"],
  ]);
  assert.deepEqual(JSON.parse(testNotificationPayload), { type: "trainer-reminder-test" });
});

test("provider failure and audit gaps do not report a delivery", async () => {
  const good = fixtures({ send: async () => { throw new Error("provider error"); } });
  assert.equal((await requestCoachPushTest(input(), good.dependencies)).status, 502);
  assert.deepEqual(good.actions.at(-1), ["record", actor.organizationId, "audit-1", "failed"]);
  const badAudit = fixtures({ record: async () => { throw new Error("audit error"); } });
  assert.deepEqual(await requestCoachPushTest(input(), badAudit.dependencies), { status: 503, body: { code: "unconfirmed" } });
});
