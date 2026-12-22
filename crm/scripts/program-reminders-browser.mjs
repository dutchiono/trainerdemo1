import assert from "node:assert/strict";

// Drive the actual signed-in Today and Profile views on both browser engines. The OS permission dialog,
// service worker subscription transport, and server responses are fixture-only here; the
// backend tests cover account ownership separately, and neither suite sends real push messages.
export async function verifyProgramReminderBrowser({ browser, phone, athleteContext, athleteId, origin }) {
  const context = await browser.newContext({ ...phone, timezoneId: "Asia/Tokyo", serviceWorkers: "block", storageState: await athleteContext.storageState() });
  try {
    await context.addInitScript((accountId) => {
      // Other walkthrough cases exercise the first-run guide. Don't let the modal
      // cover the Profile notification controls in this independent context.
      localStorage.setItem(`trainer-workspace-guide-v2:${accountId}:athlete`, "yes");
      const fixtureEndpoint = "https://push.example.test/deploy-fixture";
      const manager = {
        async getSubscription() {
          if (!localStorage.getItem("qa-push-subscription")) return null;
          return {
            endpoint: fixtureEndpoint,
            toJSON: () => ({ endpoint: fixtureEndpoint, keys: { auth: "fixture-auth", p256dh: "fixture-public" } }),
            unsubscribe: async () => { localStorage.removeItem("qa-push-subscription"); return true; },
          };
        },
        async subscribe(options) {
          if (!options.userVisibleOnly || !options.applicationServerKey.length) throw new Error("Missing subscription configuration");
          if (navigator.userActivation && !navigator.userActivation.isActive) throw new Error("No direct gesture for subscription");
          const permission = localStorage.getItem("qa-push-next-permission") ?? "granted";
          localStorage.setItem("qa-push-permission", permission);
          if (permission !== "granted") throw new DOMException("Permission denied", "NotAllowedError");
          localStorage.setItem("qa-push-subscription", "1");
          return this.getSubscription();
        },
      };
      Object.defineProperty(navigator, "standalone", { configurable: true, get: () => localStorage.getItem("qa-no-home-screen") !== "1" });
      Object.defineProperty(window, "PushManager", {
        configurable: true,
        value: localStorage.getItem("qa-no-push") === "1" ? undefined : function PushManager() {},
      });
      Object.defineProperty(window, "Notification", { configurable: true, value: {
        get permission() { return localStorage.getItem("qa-push-permission") ?? "default"; },
        async requestPermission() {
          throw new Error("PushManager.subscribe must own the only permission prompt");
        },
      } });
      Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
        register: async (path) => {
          if (path !== "/sw.js") throw new Error("Unexpected service worker");
          return { active: true, pushManager: manager, showNotification: async (_title, options) => { localStorage.setItem("qa-local-notification", options.tag); } };
        },
        getRegistration: async () => localStorage.getItem("qa-push-subscription") ? { active: true, pushManager: manager } : undefined,
      } });
    }, athleteId);

    let configured = true;
    let bound = false;
    let optIns = 0;
    let optOuts = 0;
    const endpoint = "https://push.example.test/deploy-fixture";
    await context.route("**/api/client/reminders", async (route) => {
      const request = route.request();
      if (request.method() === "GET") return route.fulfill({ json: { available: configured, publicKey: configured ? "YWJj" : null } });
      if (request.method() === "POST") {
        assert.equal(request.postDataJSON().subscription.endpoint, endpoint);
        assert.equal(request.postDataJSON().timeZone, "Asia/Tokyo");
        optIns++;
        bound = true;
      } else {
        assert.equal(request.method(), "DELETE");
        assert.equal(request.postDataJSON().endpoint, endpoint);
        optOuts++;
        bound = false;
      }
      return route.fulfill({ json: { ok: true } });
    });
    await context.route("**/api/client/reminders/status", (route) => {
      assert.equal(route.request().postDataJSON().endpoint, endpoint);
      return route.fulfill({ json: { enabled: bound } });
    });

    let page = await context.newPage();
    configured = false;
    await page.goto(origin + "/dashboard");
    assert.equal(await page.getByRole("button", { name: "Enable reminders" }).count(), 0);
    await page.getByRole("link", { name: "Notification settings" }).click();
    await page.waitForURL(origin + "/profile#notifications");
    let panel = page.getByRole("region", { name: "Notifications", exact: true });
    const enable = () => panel.getByRole("button", { name: "Enable reminders" });
    const disable = () => panel.getByRole("button", { name: "Turn off reminders" });
    async function reopenProfile() {
      // WebKit's page process repeatedly crashed when reloading the same
      // hash route after mutating mocked browser globals. A fresh tab keeps
      // the signed-in context and device state, but builds the profile anew.
      const next = await context.newPage();
      await next.goto(origin + "/profile#notifications");
      await page.close();
      page = next;
      panel = page.getByRole("region", { name: "Notifications", exact: true });
    }
    await panel.getByText(/currently unavailable/).waitFor();
    const profileHeading = page.getByRole("heading", {name: "You", exact: true});
    const privacy = page.getByRole("heading", {name: "Optional coaching data", exact: true});
    assert((await profileHeading.boundingBox()).y < (await panel.boundingBox()).y);
    assert((await panel.boundingBox()).y < (await privacy.boundingBox()).y);
    const help = page.getByRole("button",{name:"Help: restart athlete guide"});
    const tactile = page.getByRole("switch",{name:/Turn sounds and haptics/});
    await tactile.scrollIntoViewIfNeeded();
    assert.equal(await help.evaluate(el=>getComputedStyle(el).position),"static");
    assert((await help.boundingBox()).y >= (await tactile.boundingBox()).y + (await tactile.boundingBox()).height);
    if (!/iPhone|iPad/i.test(phone.userAgent)) {
      await page.evaluate(() => {
        localStorage.setItem("qa-no-home-screen","1");
        const event=new Event("beforeinstallprompt",{cancelable:true});
        Object.defineProperties(event,{prompt:{value:async()=>localStorage.setItem("qa-install-clicked","1")},userChoice:{value:Promise.resolve({outcome:"dismissed"})}});
        window.dispatchEvent(event);
        window.dispatchEvent(new Event("focus"));
      });
      const install = page.getByRole("region",{name:"Install app",exact:true});
      await install.getByRole("button",{name:"Install DeLoCo",exact:true}).click();
      assert.equal(await page.evaluate(()=>localStorage.getItem("qa-install-clicked")),"1");
      await install.getByText(/Install dismissed/).waitFor();
    }
    await page.evaluate(() => localStorage.setItem("qa-no-push", "1"));
    await reopenProfile();
    await panel.getByText(/doesn’t support push notifications/).waitFor();
    assert.equal(await panel.getByRole("button").count(), 0);
    await page.evaluate(() => localStorage.removeItem("qa-no-push"));
    configured = true;
    await reopenProfile();
    await enable().waitFor();

    if (/iPhone|iPad/i.test(phone.userAgent)) {
      await page.evaluate(() => localStorage.setItem("qa-no-home-screen", "1"));
      await reopenProfile();
      await panel.getByText(/add DeLoCo to your Home Screen/).waitFor();
      assert.equal(await enable().count(), 0);
      await page.evaluate(() => localStorage.removeItem("qa-no-home-screen"));
      await reopenProfile();
      await enable().waitFor();
    }

    await page.evaluate(() => localStorage.setItem("qa-push-next-permission", "denied"));
    await enable().click();
    await panel.getByText(/Notifications are blocked/).waitFor();
    assert.equal(optIns, 0, "a denied OS prompt must not opt in");

    await page.evaluate(() => {
      localStorage.removeItem("qa-push-permission");
      localStorage.setItem("qa-push-next-permission", "granted");
    });
    await reopenProfile();
    await enable().click();
    await disable().waitFor();
    assert.equal(optIns, 1);
    await panel.getByRole("button",{name:"Test notification on this device"}).click();
    await panel.getByText(/Test displayed on this device/).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem("qa-local-notification")),"deloco-test-reminder");
    assert.equal(optIns,1,"local test does not subscribe or send remote push");
    await reopenProfile();
    await disable().waitFor();

    // A browser subscription alone is not evidence of consent for the active account.
    bound = false;
    await reopenProfile();
    await enable().waitFor();
    assert.equal(optIns, 1, "reload cannot subscribe a different account");
    bound = true;
    configured = false;
    await reopenProfile();
    await panel.getByText(/You can still turn them off for this device/).waitFor();
    await disable().click();
    await panel.getByText(/currently unavailable/).waitFor();
    configured = true;
    await reopenProfile();
    await enable().waitFor();
    assert.equal(optOuts, 1);
    await reopenProfile();
    await enable().waitFor();
  } finally {
    await context.close();
  }
}
