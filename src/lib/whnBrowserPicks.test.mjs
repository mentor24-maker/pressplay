// Which browser-kept What Happens Next? picks may be shown, sent or kept (PP-108 round 3): shared computers and reworded questions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEntry, visitorPicks, picksToSend, picksToKeep, parseStored, keyOfQuestion, isNewestRead } from "./whnBrowserPicks.js";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const q = (over = {}) => ({ id: 5, question: "Will it pass?", options: ["Yes", "No"], answerDate: "2027-01-30", open: true, outcome: null, ...over });
const TODAY = "2026-12-28";

test("a visitor's pick shows only for the question as it was written when it was made", () => {
  const stored = { 5: makeEntry(q(), 0) };
  assert.deepEqual(visitorPicks(stored, [q()]), { 5: 0 });
  assert.deepEqual(visitorPicks(stored, [q({ question: "Will it pass today?" })]), {}, "reworded: no match");
  assert.deepEqual(visitorPicks(stored, [q({ options: ["No", "Yes"] })]), {}, "options reordered: Yes must never become No");
});

test("a pick stored the old way, as a bare option number, is never shown or sent", () => {
  assert.deepEqual(visitorPicks({ 5: 0 }, [q()]), {});
  assert.deepEqual(picksToSend({ stored: { 5: 0 }, predictions: [q()], held: {}, player: A, today: TODAY }), []);
  assert.deepEqual(parseStored("not json"), {});
  assert.deepEqual(parseStored("[1]"), {});
});

test("1: A's leftover pick is never sent as B's answer, and never shown to a visitor", () => {
  const stored = { 5: makeEntry(q(), 1, A) };
  assert.deepEqual(picksToSend({ stored, predictions: [q()], held: {}, player: B, today: TODAY }), [], "B does not send A's pick");
  assert.deepEqual(visitorPicks(stored, [q()]), {}, "a signed-out visitor does not see it as theirs either");
  const back = picksToSend({ stored, predictions: [q()], held: {}, player: A, today: TODAY });
  assert.deepEqual(back.map((x) => x.choice), [1], "A's own sign-in sends it");
});

test("1: after B signs in, A's open pick is left in the browser for A, and B's page keeps no copy of it", () => {
  const stored = { 5: makeEntry(q(), 1, A) };
  const keep = picksToKeep({ stored, predictions: [q()], held: {}, player: B, today: TODAY, sure: true });
  assert.deepEqual(keep, stored);
});

test("2: a pick the account does not hold is not shown as locked while the account cannot be read, and is kept", () => {
  const stored = { 5: makeEntry(q(), 0, A) };
  // "show nothing locked until the account read works" is the page's pickOf; what stays in storage is everything
  const keep = picksToKeep({ stored, predictions: [q()], held: {}, player: A, today: TODAY, sure: false });
  assert.deepEqual(keep, stored);
  const visitor = { 5: makeEntry(q(), 0) };
  assert.equal(picksToKeep({ stored: visitor, predictions: [q()], held: {}, player: A, today: TODAY, sure: false })[5].owner, A, "tied to the account it was sent under");
});

test("3: a visitor's Yes is not sent as No when the options were reordered before sign-in", () => {
  const stored = { 5: makeEntry(q(), 0) }; // Yes, on [Yes, No]
  const now = [q({ options: ["No", "Yes"] })];
  assert.deepEqual(picksToSend({ stored, predictions: now, held: {}, player: A, today: TODAY }), []);
  assert.deepEqual(picksToKeep({ stored, predictions: now, held: {}, player: A, today: TODAY, sure: true }), {}, "and it is dropped");
  assert.notEqual(keyOfQuestion(q()), keyOfQuestion(q({ options: ["No", "Yes"] })));
});

test("a pick is sent only for an open question the account does not hold", () => {
  const stored = { 5: makeEntry(q(), 0) };
  assert.equal(picksToSend({ stored, predictions: [q()], held: {}, player: A, today: TODAY }).length, 1);
  assert.equal(picksToSend({ stored, predictions: [q()], held: { 5: 1 }, player: A, today: TODAY }).length, 0, "the account already holds one");
  assert.equal(picksToSend({ stored, predictions: [q({ answerDate: TODAY })], held: {}, player: A, today: TODAY }).length, 0, "closed");
  assert.equal(picksToSend({ stored, predictions: [q({ outcome: 0 })], held: {}, player: A, today: TODAY }).length, 0, "decided");
});

test("what the browser keeps after sign-in: only open picks the account lacks", () => {
  const stored = { 5: makeEntry(q(), 0), 6: makeEntry(q({ id: 6 }), 0) };
  const preds = [q(), q({ id: 6 })];
  const keep = picksToKeep({ stored, predictions: preds, held: { 5: 0 }, player: A, today: TODAY, sure: true });
  assert.deepEqual(Object.keys(keep), ["6"]);
  assert.equal(keep[6].owner, A);
});

test("4: a reply to a read that started earlier than one already used is ignored", () => {
  assert.equal(isNewestRead(3, 2), true);
  assert.equal(isNewestRead(3, 3), true);
  assert.equal(isNewestRead(2, 3), false, "the slow old reply must not replace the newer one");
});
