import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const script = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://training.example";
function worker(tabs = []) {
  const handlers = {};
  const notifications = [];
  const opens = [];
  const fetches = [];
  vm.runInNewContext(script, { URL, fetch: async (url, options) => { fetches.push([url.href, options]); }, self: {
    location: { origin },
    registration: { showNotification: async (title, options) => notifications.push({ title, ...options }) },
    clients: { matchAll: async () => tabs, openWindow: async (url) => opens.push(url) },
    addEventListener: (name, callback) => { handlers[name] = callback; },
  } });
  function dispatch(name, extras = {}) {
    let promise;
    handlers[name]({ ...extras, waitUntil: (pending) => { promise = pending; } });
    return promise;
  }
  return { dispatch, notifications, opens, handlers, fetches };
}

test("program nudges have fixed lock-screen copy and retain offline handlers", async () => {
  const { dispatch, notifications, handlers } = worker();
  await dispatch("push", { data: { json: () => ({ type: "trainer-reminder", body: "private name", url: "https://elsewhere.example/" }) } });
  assert.deepEqual(notifications, [{
    title: "DeLoCo Training", body: "Open DeLoCo to see what’s due today.",
    icon: "/icon.svg", tag: "deloco-program-reminder",
  }]);
  assert.ok(handlers.install && handlers.activate && handlers.fetch);
});

test("unrelated and malformed pushes cannot display arbitrary content", async () => {
  const { dispatch, notifications } = worker();
  await dispatch("push", { data: { json: () => ({ type: "other", body: "not allowed" }) } });
  await dispatch("push", { data: { json: () => { throw new Error("bad JSON"); } } });
  assert.equal(notifications.length, 0);
});

test("tap focuses existing Today or opens the fixed same-origin destination", async () => {
  let focused = 0;
  let closed = 0;
  const notification = { tag: "deloco-program-reminder", data: { url: "https://other.example/" }, close: () => closed++ };
  const existing = worker([{ url: origin + "/dashboard", focus: async () => focused++ }]);
  await existing.dispatch("notificationclick", { notification });
  assert.deepEqual(existing.opens, []);
  assert.equal(focused, 1);
  const fresh = worker([{ url: "https://other.example/dashboard", focus: () => assert.fail("cross-origin focus") }]);
  await fresh.dispatch("notificationclick", { notification });
  assert.deepEqual(fresh.opens, [origin + "/dashboard"]);
  assert.equal(closed, 2);
});

test("appointment uses safe copy and records only an authenticated same-origin tap; own-device test does not track", async () => {
  const id = "ad019cfc-5483-4d3f-8ee9-a845030f693d";
  const { dispatch, notifications, opens, fetches } = worker();
  await dispatch("push", { data: { json: () => ({ type: "trainer-reminder", reminderKind: "appointment", deliveryId: id, title: "hidden" }) } });
  assert.equal(notifications[0].body, "Open DeLoCo to see what’s coming up.");
  assert.equal(notifications[0].data.deliveryId, id);
  assert.equal(fetches.length, 0);
  await dispatch("notificationclick", { notification: { tag: notifications[0].tag, data: notifications[0].data, close() {} } });
  assert.deepEqual(opens, [origin + "/dashboard"]);
  assert.equal(fetches[0][0], origin + "/api/client/reminders/open");
  assert.equal(fetches[0][1].credentials, "same-origin");
  assert.equal(fetches[0][1].body, JSON.stringify({ id }));
  await dispatch("push", { data: { json: () => ({ type: "trainer-reminder-test", url: "https://unrelated.example" }) } });
  await dispatch("notificationclick", { notification: { tag: notifications[1].tag, close() {} } });
  assert.equal(fetches.length, 1);
  assert.equal(opens.length, 1);
});
