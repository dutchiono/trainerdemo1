import { canSimulateStripePayment } from "./payment-simulation";
import assert from "node:assert/strict";
import test from "node:test";
import { accessLink, accessToken, pilotInviteLink } from "./client-access";
import { accessUrlToken, pilotInviteUrlToken } from "./access-url-token";
import { requiresAthleteInvite } from "./athlete-pilot";
import { validConsentOrigin } from "./consent-origin";

const origin = "https://trainer.example.test";
const token = accessToken();

test("new access email links carry the secret in a fragment, not the HTTP URL", () => {
  for (const [purpose, path] of [["RESET", "/client/reset"], ["SIGNUP", "/client/verify"]] as const) {
    const href = accessLink(origin, purpose, token);
    const url = new URL(href);
    assert.equal(url.pathname, path);
    assert.equal(url.search, "");
    assert.equal(new Request(href).url.split("#")[0], origin + path);
    assert.deepEqual(accessUrlToken(href), { token, replacementUrl: path });
  }
});

test("legacy URLs still work, removing token while preserving unrelated URL state", () => {
  assert.deepEqual(accessUrlToken(origin + "/client/reset?lang=en&token=" + token + "#help"), {
    token,
    replacementUrl: "/client/reset?lang=en#help",
  });
  assert.deepEqual(accessUrlToken(origin + "/client/reset"), { token: "", replacementUrl: null });
});

test("ambiguous or malformed tokens are removed without being submitted", () => {
  assert.deepEqual(accessUrlToken(origin + "/client/reset?token=" + token + "&token=" + token), { token: "", replacementUrl: "/client/reset" });
  assert.deepEqual(accessUrlToken(origin + "/client/reset?token=" + token + "#token=bad"), { token: "", replacementUrl: "/client/reset" });
});

test("only an explicit open mode enables public enrollment", () => {
  const prior = process.env.TRAINER_SIGNUP_MODE;
  try {
    delete process.env.TRAINER_SIGNUP_MODE;
    assert.equal(requiresAthleteInvite(), true);
    for (const wrong of ["", "unset", "OPEN", "open ", "invite-only"]) {
      assert.equal(requiresAthleteInvite(wrong), true);
    }
    assert.equal(requiresAthleteInvite("open"), false);
  } finally {
    if (prior === undefined) delete process.env.TRAINER_SIGNUP_MODE;
    else process.env.TRAINER_SIGNUP_MODE = prior;
  }
});

test("consent writes trust only explicit canonical origins, not sites or malformed input", () => {
  const primary = "https://trainer.example.test";
  const lab = "http://127.0.0.1:3121";
  const allowed = ["unsupported", primary + "/", lab];
  assert.equal(validConsentOrigin(primary, "same-origin", allowed), true);
  assert.equal(validConsentOrigin(lab, null, allowed), true);
  assert.equal(validConsentOrigin(primary, "same-origin", []), false);
  for (const origin of [null, "", "null", "https://portal.example.test", primary + "/",
    "http://trainer.example.test", "https://user@trainer.example.test", lab + "/"]) {
    assert.equal(validConsentOrigin(origin, "same-origin", allowed), false);
  }
  for (const metadata of ["cross-site", "same-site", "none", ""]) {
    assert.equal(validConsentOrigin(primary, metadata, allowed), false);
  }
});

test("pilot signup accepts one fragment only and scrubs it before form use", () => {
  const href = pilotInviteLink(origin, token);
  assert.equal(new URL(href).search, "");
  assert.equal(new URL(href).pathname, "/client/register");
  assert.deepEqual(pilotInviteUrlToken(href), { token, replacementUrl: "/client/register" });
  for (const invalid of ["?invite="+token, "#invite=bad", "#invite="+token+"&invite="+token, "?invite=bad#invite="+token]) {
    assert.deepEqual(pilotInviteUrlToken(origin+"/client/register"+invalid), { token:"", replacementUrl:"/client/register" });
  }
  assert.deepEqual(pilotInviteUrlToken(origin+"/client/register"), { token:"", replacementUrl:null });
});

test("test payments are never enabled in public enrollment or alongside real Stripe", () => {
  assert.equal(canSimulateStripePayment(false, false), true);
  assert.equal(canSimulateStripePayment(false, true), false);
  assert.equal(canSimulateStripePayment(true, false), false);
  assert.equal(canSimulateStripePayment(true, true), false);
});
