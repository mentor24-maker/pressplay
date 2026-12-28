import { test } from "node:test";
import assert from "node:assert/strict";
import { isRound, fullRound, publicRound, shuffled, latestFactFictionSatire } from "./factFictionSatire.js";

const h = (headline, answer, extra = {}) => ({ headline, answer, needs_editor_check: answer !== "fact", ...extra });
const round = (extra = {}) => ({
  id: 7, type: "satire", status: "published", published_at: "2026-12-17T12:00:00Z",
  payload: { local: true, title: "Fact, Fiction, or Satire", headlines: [
    h("Real one", "fact", { source: "Denver Post", url: "https://example.com/a", story_guid: "g1" }),
    h("Made up", "fiction"), h("Joke", "satire"),
  ] }, ...extra,
});

test("isRound accepts local satire rounds only", () => {
  assert.ok(isRound(round()));
  assert.ok(!isRound(round({ type: "quiz" })));
  assert.ok(!isRound(round({ payload: { local: false, headlines: [h("x", "fact")] } })));
  assert.ok(!isRound(null));
});

test("publicRound sends the headlines alone: no answer, source or link (PP-105)", () => {
  const r = publicRound(round({ payload: { local: true, headlines: [h("A", "fact", { source: "Reuters", url: "https://example.com/a" }), h("B", "satire")] } }));
  assert.deepEqual(r.headlines.map((x) => Object.keys(x)), [["headline"], ["headline"]]);
  const text = JSON.stringify(r);
  for (const leak of ["fact", "satire", "Reuters", "example.com", "answer"]) assert.equal(text.includes(leak), false, leak);
  assert.equal(publicRound(round({ payload: { local: true, headlines: [h("A", "fact")] } })), null);
});

test("fullRound keeps source links on facts only and drops bad urls", () => {
  const r = fullRound(round());
  assert.equal(r.headlines.length, 3);
  const fact = r.headlines.find((x) => x.answer === "fact");
  assert.equal(fact.url, "https://example.com/a");
  assert.equal(r.headlines.find((x) => x.answer === "fiction").url, "");
  const bad = fullRound(round({ payload: { local: true, headlines: [h("A", "fact", { url: "javascript:alert(1)" }), h("B", "satire")] } }));
  assert.equal(bad.headlines.find((x) => x.answer === "fact").url, "");
  assert.equal(fullRound(round({ payload: { local: true, headlines: [h("A", "fact")] } })), null);
});

test("shuffle is deterministic and keeps every item", () => {
  const list = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(shuffled(list, 7), shuffled(list, 7));
  assert.deepEqual([...shuffled(list, 7)].sort(), list);
});

test("latest reads the newest published round and surfaces errors", async () => {
  const db = (res) => ({ from: () => { const b = { select: () => b, eq: () => b, order: () => b, limit: () => Promise.resolve(res) }; return b; } });
  assert.equal((await latestFactFictionSatire(db({ data: [round()], error: null }))).id, 7);
  assert.equal(await latestFactFictionSatire(db({ data: [], error: null })), null);
  await assert.rejects(() => latestFactFictionSatire(db({ data: null, error: { message: "boom" } })), /boom/);
});

test("shuffle puts the fiction headline in every position across rounds, not always last", () => {
  for (const n of [4, 5]) {
    const list = [...Array(n - 2).fill("fact"), "fiction", "satire"];
    const seen = new Set();
    const satireSeen = new Set();
    for (let id = 1; id <= 1000; id++) {
      const out = shuffled(list, id);
      seen.add(out.indexOf("fiction"));
      satireSeen.add(out.indexOf("satire"));
    }
    assert.equal(seen.size, n, `fiction reaches every one of ${n} positions`);
    assert.equal(satireSeen.size, n, `satire reaches every one of ${n} positions`);
  }
});

test("latest skips a newest round that is unusable and shows an older good one", async () => {
  const bad = { ...round(), id: 9, payload: { ...round().payload, headlines: [round().payload.headlines[0]] } };
  const db = (res) => ({ from: () => { const b = { select: () => b, eq: () => b, order: () => b, limit: () => Promise.resolve(res) }; return b; } });
  assert.equal((await latestFactFictionSatire(db({ data: [bad, round()], error: null }))).id, 7);
});
