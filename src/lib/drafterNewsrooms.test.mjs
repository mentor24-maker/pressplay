import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newsroomIds, ownOrigin, requestedNewsroom, runAllNewsrooms, newsroomExists } from "./drafterNewsrooms.js";

const dbWith = (ids, error = null) => ({ from: () => ({ select: () => ({ order: async () => ({ data: error ? null : ids.map((id) => ({ id })), error }), eq: () => ({ maybeSingle: async () => ({ data: ids.includes(1) ? { id: 1 } : null, error: null }) }) }) }) });
const SECRET = "the-cron-secret";
const ENV = { VERCEL_PROJECT_PRODUCTION_URL: "pressplay.today" };

function harness({ ids, env = ENV, fetchFn }) {
  const ran = [];
  const recorded = [];
  return {
    ran, recorded,
    run: () => runAllNewsrooms({
      drafter: "local-quiz", supabase: dbWith(ids), secret: SECRET, env, fetchFn,
      runOne: async (id) => { ran.push(id); return { ok: true, report: `drafted for ${id}`, errors: [] }; },
      record: async (id, result) => { recorded.push([id, result]); return {}; },
    }),
  };
}

test("one newsroom: the first runs here and no extra request is sent", async () => {
  const sent = [];
  const h = harness({ ids: [1], fetchFn: async (...a) => { sent.push(a); throw new Error("must not be called"); } });
  const out = await h.run();
  assert.deepEqual(h.ran, [1]);
  assert.equal(sent.length, 0);
  assert.equal(out.ok, true);
  assert.equal(out.results.length, 1);
});

test("two newsrooms: the first runs here, the second gets one request to the site's own address carrying the secret", async () => {
  const sent = [];
  const fetchFn = async (url, init) => { sent.push([url, init]); return { ok: true, status: 200, json: async () => ({ drafter: "local-quiz", ok: true, report: "drafted for 2", errors: [] }) }; };
  const h = harness({ ids: [1, 2], fetchFn });
  const out = await h.run();
  assert.deepEqual(h.ran, [1]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "https://pressplay.today/api/cron/drafters/local-quiz?newsroom=2");
  assert.equal(sent[0][1].headers.authorization, `Bearer ${SECRET}`);
  assert.equal(sent[0][1].redirect, "error", "the secret never follows a redirect");
  assert.equal(out.ok, true);
  assert.deepEqual(out.results.map((r) => r.newsroomId), [1, 2]);
  assert.equal(h.recorded.length, 0, "the other newsroom's own run records itself");
});

test("a newsroom whose request fails, is refused or answers nothing useful is recorded as failed, and the first still ran", async () => {
  for (const [name, fetchFn] of [
    ["network failure", async () => { throw new TypeError("fetch failed"); }],
    ["refused", async () => ({ ok: false, status: 401, json: async () => ({ error: "unauthorized" }) })],
    ["not json", async () => ({ ok: true, status: 200, json: async () => { throw new Error("x"); } })],
  ]) {
    const h = harness({ ids: [1, 2, 3], fetchFn });
    const out = await h.run();
    assert.deepEqual(h.ran, [1], name);
    assert.equal(out.ok, false, name);
    assert.deepEqual(h.recorded.map(([id]) => id), [2, 3], `${name}: each other newsroom is recorded`);
    for (const [, result] of h.recorded) { assert.equal(result.ok, false); assert.match(result.report, /not started/); }
  }
});

test("a newsroom that started but failed is reported failed without a second record", async () => {
  const fetchFn = async () => ({ ok: false, status: 500, json: async () => ({ drafter: "local-quiz", ok: false, report: "capped", errors: ["cap"] }) });
  const h = harness({ ids: [1, 2], fetchFn });
  const out = await h.run();
  assert.equal(out.ok, false);
  assert.equal(h.recorded.length, 0);
  assert.equal(out.results[0].ok, true, "newsroom 1 is not affected");
});

test("no known own address: other newsrooms are recorded as failed, and no request is sent", async () => {
  let called = false;
  const h = harness({ ids: [1, 2], env: {}, fetchFn: async () => { called = true; } });
  const out = await h.run();
  assert.equal(called, false);
  assert.equal(out.ok, false);
  assert.deepEqual(h.recorded.map(([id]) => id), [2]);
});

test("the own address comes from the environment only, and is checked", () => {
  assert.equal(ownOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "pressplay.today" }), "https://pressplay.today");
  assert.equal(ownOrigin({ VERCEL_URL: "pressplay-abc.vercel.app" }), "https://pressplay-abc.vercel.app");
  assert.equal(ownOrigin({ VERCEL_URL: "https://x.example/" }), "https://x.example");
  assert.equal(ownOrigin({}), null);
  assert.equal(ownOrigin({ VERCEL_URL: "evil.example/path?x=1" }), null);
  assert.equal(ownOrigin({ VERCEL_URL: "a b" }), null);
  const route = readFileSync(new URL("../app/api/cron/drafters/[drafter]/route.js", import.meta.url), "utf8");
  assert.doesNotMatch(route, /request\.url[^\n]*fetch|headers\.get\("host"\)|x-forwarded/i, "the route never builds an address from the request");
});

test("newsroom list: first first, others in order; a failed read is said, not hidden", async () => {
  assert.deepEqual(await newsroomIds(dbWith([3, 1, 2])), { ids: [1, 3, 2] });
  assert.deepEqual(await newsroomIds(dbWith([1])), { ids: [1] });
  assert.match((await newsroomIds(dbWith([], { message: "down" }))).error, /down/);
  const out = await runAllNewsrooms({ drafter: "local-quiz", supabase: dbWith([], { message: "down" }), secret: SECRET, env: ENV, fetchFn: async () => {}, runOne: async (id) => ({ ok: true, report: "r", errors: [] }), record: async () => ({}) });
  assert.equal(out.ok, false, "an unreadable newsroom list fails the run");
  assert.equal(out.results[0].newsroomId, 1, "the first newsroom still ran");
});

test("the request's newsroom: whole numbers only", () => {
  assert.equal(requestedNewsroom("https://x.example/a"), null);
  assert.equal(requestedNewsroom("https://x.example/a?newsroom=2"), 2);
  for (const bad of ["abc", "0", "-1", "1.5", "", "1e3", "99999999999"]) assert.ok(requestedNewsroom(`https://x.example/a?newsroom=${bad}`).error, bad);
});

test("a named newsroom must exist", async () => {
  assert.equal(await newsroomExists(dbWith([1]), 1), true);
  assert.equal(await newsroomExists(dbWith([]), 1), false);
  assert.equal(await newsroomExists(dbWith([1]), "x"), false);
});
