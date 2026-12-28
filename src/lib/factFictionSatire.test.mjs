import { test } from "node:test";
import assert from "node:assert/strict";
import { isRound, fullRound, publicRound, shownOrder, latestFactFictionSatire } from "./factFictionSatire.js";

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

test("the shown order ignores the order headlines were saved in (PP-105)", () => {
  const items = [h("Real one", "fact"), h("Real two", "fact"), h("Real three", "fact"), h("Made up", "fiction"), h("Joke", "satire")];
  const order = (list) => publicRound(round({ payload: { local: true, headlines: list } })).headlines.map((x) => x.headline);
  const forward = order(items);
  assert.deepEqual(order([...items].reverse()), forward);
  assert.deepEqual(order([items[3], items[4], items[0], items[1], items[2]]), forward);
  assert.deepEqual([...forward].sort(), items.map((x) => x.headline).sort());
});

test("latest reads the newest published round and surfaces errors", async () => {
  const db = (res) => ({ from: () => { const b = { select: () => b, eq: () => b, order: () => b, limit: () => Promise.resolve(res) }; return b; } });
  assert.equal((await latestFactFictionSatire(db({ data: [round()], error: null }))).id, 7);
  assert.equal(await latestFactFictionSatire(db({ data: [], error: null })), null);
  await assert.rejects(() => latestFactFictionSatire(db({ data: null, error: { message: "boom" } })), /boom/);
});

test("latest skips a newest round that is unusable and shows an older good one", async () => {
  const bad = { ...round(), id: 9, payload: { ...round().payload, headlines: [round().payload.headlines[0]] } };
  const db = (res) => ({ from: () => { const b = { select: () => b, eq: () => b, order: () => b, limit: () => Promise.resolve(res) }; return b; } });
  assert.equal((await latestFactFictionSatire(db({ data: [bad, round()], error: null }))).id, 7);
});
