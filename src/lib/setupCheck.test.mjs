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
