import assert from "node:assert/strict";
import test from "node:test";
import { accessLink, accessToken } from "./client-access";
import { accessUrlToken } from "./access-url-token";
import { requiresAthleteInvite } from "./athlete-pilot";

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
