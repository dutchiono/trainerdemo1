import assert from "node:assert/strict";

export async function verifyCoachPushSelfTestBrowser({ origin, prisma, browser, phone, ownerBrowser, unauthorizedBrowsers }) {
  assert.equal(origin, "http://127.0.0.1:3121");
  const api = origin + "/api/test-accounts/push-self-test";
  const endpoint = "https://fcm.googleapis.com/wp/disposable-coach-self-test";
  const keys = { auth: "A".repeat(22), p256dh: "B" + "A".repeat(86) };
  const headers = { origin, "sec-fetch-site": "same-origin" };
  const input = { subscription: { endpoint, keys }, timeZone: "America/New_York" };
  const deliveries = await prisma.reminderDelivery.count();
  const devices = await prisma.reminderPushDevice.count();
  const ctx = await browser.newContext({ ...phone, timezoneId: "America/New_York", storageState: await ownerBrowser.storageState(), serviceWorkers: "block" });
  const guest = await browser.newContext();
  try {
    const owner = await ownerBrowser.request.get(api);
    assert.equal(owner.status(), 200);
    assert.deepEqual(await owner.json(), { available: false, publicKey: null });
    for (const denied of [...unauthorizedBrowsers, guest]) {
      assert.equal((await denied.request.get(api)).status(), 403);
      assert.equal((await denied.request.post(api, { headers, data: input })).status(), 403);
    }
    assert.equal((await ownerBrowser.request.post(api, { headers: { origin: "https://other.example.test", "sec-fetch-site": "cross-site" }, data: input })).status(), 403);
    await ctx.addInitScript(({ endpoint, keys }) => {
      Object.defineProperty(navigator, "standalone", { configurable: true, get: () => true });
      Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
      Object.defineProperty(window, "Notification", { configurable: true, value: { permission: "default" } });
      const subscription = { endpoint, toJSON: () => ({ endpoint, keys }) };
      const manager = {
        async getSubscription() { return sessionStorage.getItem("fixture-shared-subscription") ? subscription : null; },
        async subscribe(options) {
          if (!options.userVisibleOnly || !options.applicationServerKey.length) throw new Error("Missing fixture push options");
          if (navigator.userActivation && !navigator.userActivation.isActive) throw new Error("Expected a direct device gesture");
          return subscription;
        },
      };
      Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
        register: async () => ({ active: true, pushManager: manager }),
      } });
    }, { endpoint, keys });
    let submitted = 0;
    await ctx.route(api, async (route) => {
      const request = route.request();
      if (request.method() === "GET") return route.fulfill({ json: { available: true, publicKey: "YWJj" } });
      assert.equal(request.method(), "POST");
      assert.deepEqual(request.postDataJSON(), input);
      submitted++;
      return route.fulfill({ json: { accepted: true } });
    });
    const page = await ctx.newPage();
    await page.goto(origin + "/test-accounts");
    const region = page.getByRole("region", { name: "Test notifications", exact: true });
    const send = region.getByRole("button", { name: "Send test to this device", exact: true });
    await send.click();
    await region.getByText(/The push service accepted the test.*acceptance doesn.t confirm that you saw it/i).waitFor();
    assert.equal(submitted, 1);
    await page.evaluate(() => { sessionStorage.setItem("fixture-shared-subscription", "1"); localStorage.clear(); });
    await page.reload();
    await region.getByText(/This browser already has a notification subscription/i).waitFor();
    assert.equal(await send.count(), 0);
    assert.equal(submitted, 1);
    assert.equal(await prisma.reminderDelivery.count(), deliveries);
    assert.equal(await prisma.reminderPushDevice.count(), devices);
  } finally {
    await Promise.all([ctx.close(), guest.close()]);
  }
}
