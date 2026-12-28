// What the results panel and the game do when the player changes (What Happens Next?, PP-108, round 5 review).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastPickPlan, asPlayer } from "./whnLastPick.js";
import { checkSequence } from "./whnCheck.js";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const entry = (expect) => ({ gameId: 5, question: "Will it pass?", options: ["Yes", "No"], choice: 0, ...(expect === undefined ? {} : { expect }) });

test("a visitor's last pick is asked for again only after it has joined the account, and as the player who signed in", () => {
  assert.equal(lastPickPlan(entry("")), "join-first");
  const joined = asPlayer(entry(""), A);
  assert.equal(joined.expect, A, "not the old visitor label, which the server refuses once someone is signed in");
  assert.equal(joined.choice, 0);
  assert.equal(lastPickPlan(joined), "resend", "from then on a different sign-in is refused by the server");
});

test("a pick made for a player carries that player's id, and a quiz answer is left as it was", () => {
  assert.equal(lastPickPlan(entry(A)), "resend");
  assert.equal(lastPickPlan(entry(undefined)), "resend");
  assert.equal(lastPickPlan(null), "none");
});

const fake = (reads, { joined = true, current = () => true } = {}) => {
  const calls = [];
  const queue = [...reads];
  return {
    calls,
    deps: {
      refresh: async () => { calls.push("read"); return queue.shift(); },
      claim: async () => { calls.push("move"); return joined; },
      isCurrent: current,
    },
  };
};

test("a sign-in check reads, moves the visitor's earlier picks to the account, and reads again", async () => {
  const f = fake([{ state: "in", player: A, mine: 1 }, { state: "in", player: A, mine: 2 }]);
  const out = await checkSequence(f.deps);
  assert.deepEqual(f.calls, ["read", "move", "read"]);
  assert.deepEqual(out, { found: { state: "in", player: A, mine: 2 } });
});

test("after a pick was refused because the sign-in changed, the same whole check runs for whoever is playing now", async () => {
  // The old code only read here, so a visitor's earlier picks stayed behind on the cookie and the page offered them again.
  const f = fake([{ state: "in", player: B }, { state: "in", player: B }]);
  await checkSequence(f.deps);
  assert.deepEqual(f.calls, ["read", "move", "read"], "read, move, read; not read only");
});

test("a visitor is only read; nothing is moved", async () => {
  const f = fake([{ state: "out" }]);
  assert.deepEqual(await checkSequence(f.deps), { found: { state: "out" } });
  assert.deepEqual(f.calls, ["read"]);
});

test("picks that could not join the account are reported, and the first read stands", async () => {
  const first = { state: "in", player: A };
  const out = await checkSequence(fake([first], { joined: false }).deps);
  assert.deepEqual(out, { joinFailed: true, found: first });
});

test("a different player between the two reads, or a newer check, ends this one without a result", async () => {
  assert.deepEqual(await checkSequence(fake([{ state: "in", player: A }, { state: "in", player: B }]).deps), { someoneElse: true });
  let n = 0;
  assert.deepEqual(await checkSequence(fake([{ state: "in", player: A }, { state: "in", player: A }], { current: () => ++n < 2 }).deps), { stale: true });
  assert.deepEqual(await checkSequence(fake([{ state: "unavailable" }], { current: () => false }).deps), { stale: true });
});

test("when the second read fails the first stands", async () => {
  const first = { state: "in", player: A, mine: 1 };
  assert.deepEqual(await checkSequence(fake([first, { state: "unavailable" }]).deps), { found: first });
});
