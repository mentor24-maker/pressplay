import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSetup, SETUP_KEYS } from "./setupCheck.js";

// Made-up values: no real secret belongs in a test.
const full = () => Object.fromEntries(SETUP_KEYS.map((k) => [k.name, `made-up-${k.name}-value`]));

test("every key set: all four read set", () => {
  const r = checkSetup(full());
  assert.equal(r.length, 4);
  assert.ok(r.every((k) => k.set));
});

test("a missing key is the only one reported missing, with its what-breaks line", () => {
  const env = full();
  delete env.ANTHROPIC_API_KEY;
  const r = checkSetup(env);
  assert.deepEqual(r.filter((k) => !k.set).map((k) => k.name), ["ANTHROPIC_API_KEY"]);
  assert.match(r.find((k) => !k.set).breaks, /drafters cannot write games/);
});

test("empty and spaces-only count as missing", () => {
  for (const bad of ["", "   ", "\t\n"]) {
    const env = { ...full(), CRON_SECRET: bad };
    assert.equal(checkSetup(env).find((k) => k.name === "CRON_SECRET").set, false);
  }
});

test("an empty environment reports all four missing", () => {
  assert.ok(checkSetup({}).every((k) => !k.set));
  assert.ok(checkSetup().every((k) => !k.set));
});

test("the output never contains a value or any part of it", () => {
  const env = full();
  const out = JSON.stringify(checkSetup(env));
  for (const v of Object.values(env)) {
    assert.ok(!out.includes(v));
    assert.ok(!out.includes(v.slice(0, 8) + "-" + v.slice(-6)));
  }
  assert.ok(!out.includes("made-up-"));
});

import { checkSignupSwitch } from "./setupCheck.js";

const KEY = "made-up-public-key-value";
const answer = (body, init = {}) => async () => ({ ok: init.ok ?? true, status: init.status ?? 200, json: async () => body });
const run = (fetchImpl, extra = {}) => checkSignupSwitch({ url: "https://example.supabase.test/", anonKey: KEY, fetchImpl, ...extra });

test("sign-ups: only disable_signup true is off", async () => {
  assert.deepEqual(await run(answer({ disable_signup: true })), { state: "off" });
  assert.deepEqual(await run(answer({ disable_signup: false })), { state: "on" });
});

test("sign-ups: a missing field, strings and an error reply are unreadable, never off", async () => {
  for (const f of [answer({}), answer({ disable_signup: "true" }), answer({ disable_signup: 1 }), answer(null), answer({ disable_signup: true }, { ok: false, status: 500 })]) {
    assert.equal((await run(f)).state, "unreadable");
  }
});

test("sign-ups: a timeout, a network failure and bad JSON are unreadable", async () => {
  const timeout = async () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  const net = async () => { throw new Error(`failed with ${KEY}`); };
  const badJson = async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad"); } });
  const t = await run(timeout);
  assert.equal(t.state, "unreadable");
  assert.match(t.reason, /did not answer/);
  assert.equal((await run(net)).state, "unreadable");
  assert.equal((await run(badJson)).state, "unreadable");
});

test("sign-ups: missing settings are unreadable and nothing is fetched", async () => {
  let called = false;
  const f = async () => { called = true; return {}; };
  assert.equal((await checkSignupSwitch({ url: "", anonKey: KEY, fetchImpl: f })).state, "unreadable");
  assert.equal((await checkSignupSwitch({ url: "https://x.test", anonKey: undefined, fetchImpl: f })).state, "unreadable");
  assert.equal(called, false);
});

test("sign-ups: the key is sent as the apikey header, and never appears in any result", async () => {
  let seen;
  const f = async (u, init) => { seen = { u, init }; return { ok: false, status: 401, json: async () => ({}) }; };
  const r = await run(f);
  assert.equal(seen.u, "https://example.supabase.test/auth/v1/settings");
  assert.equal(seen.init.headers.apikey, KEY);
  assert.ok(!JSON.stringify(r).includes(KEY));
  const net = async () => { throw new Error(`failed with ${KEY}`); };
  assert.ok(!JSON.stringify(await run(net)).includes(KEY));
});
