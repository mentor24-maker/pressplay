// PP-96: the Missed Stories matching.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanOutlet, localOutlets, missedEvents } from "./adminCoverage.js";

const NOW = Date.parse("2026-12-27T18:00:00Z");
const hoursAgo = (h) => new Date(NOW - h * 3600 * 1000).toISOString();
const OUTLETS = ["Denverite", "Colorado Sun", "9NEWS Denver"];
const story = (guid, source, h, title = `${source} ${guid}`) => ({ guid, source, title, url: `https://x/${guid}`, published_at: hoursAgo(h) });
const link = (guid, key) => ({ story_guid: guid, event_key: key });
const run = (stories, links, covered = [], extra = {}) => missedEvents({ outlet: "Denverite", outlets: OUTLETS, stories, links, covered, now: NOW, ...extra });

test("an event only other local outlets ran is listed", () => {
  const res = run([story("a", "Colorado Sun", 5)], [link("a", "e1")]);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].eventKey, "e1");
  assert.deepEqual(res.rows[0].outlets, ["Colorado Sun"]);
});

test("an event the outlet covered is not listed", () => {
  assert.equal(run([story("a", "Colorado Sun", 5)], [link("a", "e1")], ["e1"]).rows.length, 0);
});

test("a story the outlet ran more than 48 hours ago still counts as coverage", () => {
  // The caller passes the outlet's event keys of any age; the old story is not in `stories` at all.
  const res = run([story("a", "Colorado Sun", 5), story("old", "Denverite", 100)], [link("a", "e1"), link("old", "e1")], ["e1"]);
  assert.equal(res.rows.length, 0);
});

test("the picked outlet's own stories never list an event, and a story older than 48 hours does not either", () => {
  const res = run([story("own", "Denverite", 2), story("late", "Colorado Sun", 60)], [link("own", "e1"), link("late", "e2")]);
  assert.equal(res.rows.length, 0);
});

test("an event only a national feed ran is not listed, and a national story is not in the outlets column", () => {
  const res = run([story("n", "NPR Top Stories", 3), story("a", "Colorado Sun", 4), story("b", "NPR Top Stories", 2)], [link("n", "e1"), link("a", "e2"), link("b", "e2")]);
  assert.deepEqual(res.rows.map((r) => r.eventKey), ["e2"]);
  assert.deepEqual(res.rows[0].outlets, ["Colorado Sun"]);
});

test("two stories from one outlet count once", () => {
  const res = run([story("a", "Colorado Sun", 5), story("b", "Colorado Sun", 4)], [link("a", "e1"), link("b", "e1")]);
  assert.equal(res.rows[0].count, 1);
  assert.deepEqual(res.rows[0].outlets, ["Colorado Sun"]);
});

test("a story with no event is left out and counted", () => {
  const res = run([story("a", "Colorado Sun", 5), story("b", "9NEWS Denver", 4)], [link("a", "e1")]);
  assert.equal(res.rows.length, 1);
  assert.equal(res.unmatched, 1);
});

test("the headline and time come from the first other outlet to run it", () => {
  const res = run(
    [story("late", "9NEWS Denver", 2, "Later headline"), story("first", "Colorado Sun", 9, "First headline")],
    [link("late", "e1"), link("first", "e1")],
  );
  assert.equal(res.rows[0].title, "First headline");
  assert.equal(res.rows[0].url, "https://x/first");
  assert.equal(res.rows[0].firstAt, hoursAgo(9));
  assert.equal(res.rows[0].count, 2);
  assert.deepEqual(res.rows[0].outlets, ["9NEWS Denver", "Colorado Sun"]);
});

test("an older story by another outlet still gives the row its first outlet, headline, time and count", () => {
  const res = run(
    [story("old", "9NEWS Denver", 55, "Older headline"), story("new", "Colorado Sun", 20, "Newer headline")],
    [link("old", "e1"), link("new", "e1")],
  );
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].title, "Older headline");
  assert.equal(res.rows[0].firstAt, hoursAgo(55));
  assert.equal(res.rows[0].count, 2);
  assert.deepEqual(res.rows[0].outlets, ["9NEWS Denver", "Colorado Sun"]);
});

test("a story dated up to an hour ahead counts; further ahead does not", () => {
  const res = run([story("a", "9NEWS Denver", -0.33), story("b", "Colorado Sun", -3)], [link("a", "e1"), link("b", "e2")]);
  assert.deepEqual(res.rows.map((r) => r.eventKey), ["e1"]);
});

test("compared counts events checked, so an all-clear is only claimed when something was compared", () => {
  assert.equal(run([], []).compared, 0);
  assert.equal(run([story("a", "Colorado Sun", 5)], []).compared, 0);
  const covered = run([story("a", "Colorado Sun", 5)], [link("a", "e1")], ["e1"]);
  assert.equal(covered.rows.length, 0);
  assert.equal(covered.compared, 1);
});

test("the picked outlet's own stories with no event are passed through", () => {
  assert.equal(run([story("a", "Colorado Sun", 5)], [link("a", "e1")], [], { ownUnmatched: 2 }).ownUnmatched, 2);
});

test("most outlets first, then newest first", () => {
  const res = run(
    [story("a", "Colorado Sun", 8), story("b", "Colorado Sun", 3), story("c", "Colorado Sun", 6), story("d", "9NEWS Denver", 5)],
    [link("a", "old1"), link("b", "new1"), link("c", "two"), link("d", "two")],
  );
  assert.deepEqual(res.rows.map((r) => r.eventKey), ["two", "new1", "old1"]);
});

test("the picker offers exactly the loc feeds, each once, and cleanOutlet refuses anything else", () => {
  const names = localOutlets([
    { name: "NPR", category: "top" }, { name: "Denverite", category: "loc" }, { name: "Westword", category: "loc" }, { name: "Denverite", category: "loc" },
  ]);
  assert.deepEqual(names, ["Denverite", "Westword"]);
  assert.equal(cleanOutlet("Westword", names), "Westword");
  assert.equal(cleanOutlet("NPR", names), null);
  assert.equal(cleanOutlet("Nowhere", names), null);
  assert.equal(cleanOutlet(undefined, names), null);
});
