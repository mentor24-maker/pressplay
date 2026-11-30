import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPicks, SLOTS, PICK_MAX_AGE_HOURS } from "./todaysFive.js";

const NOW = Date.parse("2026-11-30T18:00:00Z");
const hoursAgo = (h) => new Date(NOW - h * 36e5).toISOString();
/** Five good picks: slots 1 to 5, five different stories, each a few hours old. */
const good = () => [1, 2, 3, 4, 5].map((slot) => ({ slot, story_guid: `g${slot}`, published_at: hoursAgo(slot) }));

const problemsOf = (picks, now = NOW) => {
  const r = checkPicks(picks, now);
  assert.equal(r.ok, false, "expected the picks to be refused");
  assert.ok(r.problems.length > 0);
  for (const p of r.problems) assert.equal(typeof p, "string");
  return r.problems;
};

test("five good picks pass", () => {
  assert.equal(SLOTS, 5);
  assert.equal(PICK_MAX_AGE_HOURS, 48);
  assert.deepEqual(checkPicks(good(), NOW), { ok: true });
});

test("the order the picks arrive in does not matter", () => {
  assert.deepEqual(checkPicks(good().reverse(), NOW), { ok: true });
});

test("four picks are refused, and the problem says how many there are", () => {
  const problems = problemsOf(good().slice(0, 4));
  assert.ok(problems.includes("Today's Five needs exactly 5 picks; there are 4."));
  assert.ok(problems.includes("Slot 5 has no story."));
});

test("six picks are refused", () => {
  const picks = [...good(), { slot: 5, story_guid: "g6", published_at: hoursAgo(1) }];
  const problems = problemsOf(picks);
  assert.ok(problems.includes("Today's Five needs exactly 5 picks; there are 6."));
  assert.ok(problems.includes("Slot 5 is used 2 times; each slot holds one story."));
});

test("no picks at all, and something that is not a list, are refused", () => {
  assert.ok(problemsOf([]).includes("Today's Five needs exactly 5 picks; there are 0."));
  assert.deepEqual(checkPicks(null, NOW), { ok: false, problems: ["The picks are not a list."] });
});

test("the same story twice is refused, naming the story", () => {
  const picks = good();
  picks[3].story_guid = "g1";
  const problems = problemsOf(picks);
  assert.deepEqual(problems, ['Story "g1" is picked 2 times; a story may appear once a day.']);
});

test("a repeated slot is refused, and the slot it leaves empty is named", () => {
  const picks = good();
  picks[4].slot = 2;
  const problems = problemsOf(picks);
  assert.deepEqual(problems, ["Slot 2 is used 2 times; each slot holds one story.", "Slot 5 has no story."]);
});

test("a slot outside 1 to 5 is refused", () => {
  for (const bad of [0, 6, 2.5, "3", undefined]) {
    const picks = good();
    picks[2].slot = bad;
    const problems = problemsOf(picks);
    assert.ok(problems.includes(`Slot ${JSON.stringify(bad)} is not a slot: slots run from 1 to 5.`), String(bad));
    assert.ok(problems.includes("Slot 3 has no story."));
  }
});

test("a story published more than 48 hours before now is refused, saying how old it is", () => {
  const picks = good();
  picks[1].published_at = hoursAgo(49);
  assert.deepEqual(problemsOf(picks), ['Story "g2" was published 49 hours ago; picks must be from the last 48 hours.']);
});

test("a story exactly 48 hours old passes; one millisecond older does not", () => {
  const edge = good();
  edge[0].published_at = hoursAgo(48);
  assert.deepEqual(checkPicks(edge, NOW), { ok: true });
  const past = good();
  past[0].published_at = new Date(NOW - 48 * 36e5 - 1).toISOString();
  assert.deepEqual(problemsOf(past), ['Story "g1" was published 48 hours ago; picks must be from the last 48 hours.']);
});

test("publication times may be Dates or milliseconds, and now may be a Date", () => {
  const picks = good().map((p, i) => ({ ...p, published_at: i % 2 ? new Date(p.published_at) : Date.parse(p.published_at) }));
  assert.deepEqual(checkPicks(picks, new Date(NOW)), { ok: true });
});

test("a pick with no story or no readable time is refused, never passed", () => {
  const noGuid = good();
  noGuid[0].story_guid = "";
  assert.ok(problemsOf(noGuid).includes("The pick in slot 1 names no story."));
  const noTime = good();
  noTime[0].published_at = "not a date";
  assert.ok(problemsOf(noTime).includes('Story "g1" has no readable publication time.'));
});

test("an unreadable now refuses the picks instead of skipping the 48-hour rule", () => {
  assert.deepEqual(checkPicks(good(), "never"), {
    ok: false, problems: ["The current time is not readable, so the 48-hour rule cannot be checked."],
  });
});

test("every problem is reported at once, not only the first", () => {
  const picks = good().slice(0, 4);
  picks[1].story_guid = "g1";
  picks[2].published_at = hoursAgo(72);
  const problems = problemsOf(picks);
  assert.equal(problems.length, 4, problems.join(" | "));
});
