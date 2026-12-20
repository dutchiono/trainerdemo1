const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = readFileSync(join(__dirname, "../public/sw.js"), "utf8");
const origin = "https://training.example";
function worker(tabs = []) {
  const handlers = {};
  const notifications = [];
  const opens = [];
  vm.runInNewContext(script, { URL, self: {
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
  return { dispatch, notifications, opens, handlers };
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
