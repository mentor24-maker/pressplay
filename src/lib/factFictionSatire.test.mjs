import { test } from "node:test";
import assert from "node:assert/strict";
import { isRound, publicRound, shuffled, latestFactFictionSatire } from "./factFictionSatire.js";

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

test("publicRound keeps source links on facts only and drops bad urls", () => {
  const r = publicRound(round());
  assert.equal(r.headlines.length, 3);
  const fact = r.headlines.find((x) => x.answer === "fact");
  assert.equal(fact.url, "https://example.com/a");
  assert.equal(r.headlines.find((x) => x.answer === "fiction").url, "");
  const bad = publicRound(round({ payload: { local: true, headlines: [h("A", "fact", { url: "javascript:alert(1)" }), h("B", "satire")] } }));
  assert.equal(bad.headlines.find((x) => x.answer === "fact").url, "");
  assert.equal(publicRound(round({ payload: { local: true, headlines: [h("A", "fact")] } })), null);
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
