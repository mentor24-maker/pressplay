import { test } from "node:test";
import assert from "node:assert/strict";
import { likeExact, repairMissingName, nameInUse, freeNeutralName, saveDisplayName, setLeaderboardHidden, loadSettings } from "./profileSettings.js";

const ME = "me-1";
// A tiny in-memory `profiles` table: ilike is exact and case-insensitive, and the unique rule is enforced on update like the database does.
function fakeDb(rows, { failRead = false, failWrite = false, failList = false } = {}) {
  const key = (n) => String(n ?? "").trim().toLowerCase();
  return {
    rows,
    from() {
      const q = { eqId: null, neqId: null, ilike: null, update: null };
      const api = {
        select: () => api,
        // ilike as Postgres reads it: \\ escapes, % is anything, _ is any one character, and (Supabase's web API) * is anything.
        ilike: (_c, pattern) => {
          let re = "";
          for (let i = 0; i < pattern.length; i++) {
            const c = pattern[i];
            if (c === "\\") re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            else if (c === "%" || c === "*") re += ".*";
            else if (c === "_") re += ".";
            else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          }
          q.ilike = new RegExp(`^${re}$`, "i");
          return api;
        },
        neq: (_c, v) => { q.neqId = v; return api; },
        eq: (_c, v) => { q.eqId = v; return api; },
        update: (v) => { q.update = v; return api; },
        upsert: (v) => { const row = rows.find((r) => r.id === v.id); if (row) Object.assign(row, v); else rows.push({ ...v }); return Promise.resolve({ error: null }); },
        limit: () => Promise.resolve(api.run(true)),
        maybeSingle: () => Promise.resolve(api.run(false)),
        run(list) {
          if (failList && list && !q.update) return { data: null, error: { message: "down" } };
          if (failRead && !q.update) return { data: null, error: { message: "down" } };
          if (q.update) {
            if (failWrite) return { data: null, error: { message: "down" } };
            const row = rows.find((r) => r.id === q.eqId);
            if (!row) return { data: null, error: null };
            if (q.update.display_name && rows.some((r) => r.id !== row.id && key(r.display_name) === key(q.update.display_name))) {
              return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "profiles_display_name_unique"' } };
            }
            Object.assign(row, q.update);
            return { data: { ...row }, error: null };
          }
          let found = rows.filter((r) => (q.ilike === null || q.ilike.test(String(r.display_name ?? ""))) && (q.neqId === null || r.id !== q.neqId) && (q.eqId === null || r.id === q.eqId));
          return { data: list ? found.map((r) => ({ id: r.id, display_name: r.display_name })) : found[0] ?? null, error: null };
        },
      };
      return api;
    },
  };
}
const profiles = () => [{ id: ME, display_name: "Sam", leaderboard_hidden: false }, { id: "other", display_name: "Alex Kim", leaderboard_hidden: false }];

test("wildcard characters in a name match only themselves", () => {
  assert.equal(likeExact("100%_a\\b"), "100\\%\\_a\\\\b");
});

test("a name another player has is taken in any capitals or with extra spaces", async () => {
  const db = fakeDb(profiles());
  assert.deepEqual(await nameInUse(db, "ALEX KIM", ME), { taken: true });
  assert.deepEqual(await nameInUse(db, "alex kim", ME), { taken: true });
  assert.deepEqual(await nameInUse(db, "Free Name", ME), { taken: false });
  assert.ok((await nameInUse(fakeDb(profiles(), { failRead: true }), "x", ME)).error);
});

test("saving a name: refused when taken, saved and read back otherwise", async () => {
  const db = fakeDb(profiles());
  assert.deepEqual(await saveDisplayName(db, ME, "  ALEX   kim "), { error: "That name is taken. Please choose another." });
  assert.equal(db.rows[0].display_name, "Sam");
  assert.match((await saveDisplayName(db, ME, "me@example.com")).error, /email address/);
  assert.deepEqual(await saveDisplayName(db, ME, " Sam   Lee "), { ok: true, name: "Sam Lee" });
  assert.equal(db.rows[0].display_name, "Sam Lee");
});

test("a player can save their own name again, or change only its capitals", async () => {
  const db = fakeDb(profiles());
  assert.deepEqual(await saveDisplayName(db, ME, "Sam"), { ok: true, name: "Sam" });
  assert.deepEqual(await saveDisplayName(db, ME, "SAM"), { ok: true, name: "SAM" });
  assert.equal(db.rows[0].display_name, "SAM");
});

test("two saves of one name at once: the database refuses the second and the player sees a plain message", async () => {
  // The name check passes for both (nobody has "Racer" yet); another player's save then lands before ours is written.
  const shared = profiles();
  const racing = fakeDb(shared);
  const from = racing.from.bind(racing);
  racing.from = () => {
    const api = from();
    const limit = api.limit;
    api.limit = (n) => { const out = limit(n); shared.push({ id: "third", display_name: "Racer" }); return out; };
    return api;
  };
  assert.deepEqual(await saveDisplayName(racing, ME, "Racer"), { error: "That name is taken. Please choose another." });
  assert.equal(shared.filter((r) => r.display_name.toLowerCase() === "racer").length, 1);
  assert.equal(shared[0].display_name, "Sam");
});

test("a failed or missing write is said plainly", async () => {
  assert.match((await saveDisplayName(fakeDb(profiles(), { failWrite: true }), ME, "New")).error, /not saved/);
  assert.match((await saveDisplayName(fakeDb(profiles()), "ghost", "New")).error, /player profile/);
  assert.match((await saveDisplayName(fakeDb(profiles(), { failRead: true }), ME, "New")).error, /could not be checked/);
});

test("a neutral name is a free Player and four digits", async () => {
  const db = fakeDb([{ id: "a", display_name: "Player 1000" }]);
  const draws = [0, 0.5]; // 0 gives "Player 1000", which is taken; 0.5 gives "Player 5500"
  let i = 0;
  assert.equal(await freeNeutralName(db, () => draws[i++]), "Player 5500");
  assert.equal(await freeNeutralName(fakeDb([], { failRead: true })), null);
});

test("leaving and rejoining the leaderboard are saved and read back", async () => {
  const db = fakeDb(profiles());
  assert.deepEqual(await setLeaderboardHidden(db, ME, true), { ok: true, hidden: true });
  assert.equal(db.rows[0].leaderboard_hidden, true);
  assert.deepEqual(await setLeaderboardHidden(db, ME, false), { ok: true, hidden: false });
  assert.match((await setLeaderboardHidden(fakeDb(profiles(), { failWrite: true }), ME, true)).error, /not saved/);
  assert.match((await setLeaderboardHidden(fakeDb(profiles()), "ghost", true)).error, /player profile/);
});

test("the settings page reads the name and the leaderboard choice", async () => {
  assert.deepEqual(await loadSettings(fakeDb(profiles()), ME), { name: "Sam", hidden: false });
  assert.deepEqual(await loadSettings(fakeDb(profiles()), "ghost"), { noProfile: true });
  assert.ok((await loadSettings(fakeDb(profiles(), { failRead: true }), ME)).error);
});

test("a free name with * in it is not refused as taken, and a taken one still is", async () => {
  const db = fakeDb([{ id: "a", display_name: "Samantha Lib" }, { id: "b", display_name: "Odd*Name" }]);
  assert.deepEqual(await nameInUse(db, "Samantha*", ME), { taken: false });
  assert.deepEqual(await nameInUse(db, "***", ME), { taken: false });
  assert.deepEqual(await nameInUse(db, "odd*name", ME), { taken: true });
  assert.deepEqual(await nameInUse(db, "Odd?Name", ME), { taken: false });
});

test("sign-in fills a missing name, but leaves the profile alone when it could not be read", async () => {
  const user = { id: "u1", user_metadata: { display_name: "Sam" } };
  const lost = fakeDb([{ id: "u1", display_name: "Riverfox" }], { failRead: true });
  assert.deepEqual(await repairMissingName(lost, user), { skipped: true });
  assert.equal(lost.rows[0].display_name, "Riverfox");
  const named = fakeDb([{ id: "u1", display_name: "Riverfox" }]);
  assert.deepEqual(await repairMissingName(named, user), { skipped: true });
  assert.equal(named.rows[0].display_name, "Riverfox");
});

test("sign-in keeps the registered name for next time when the name check fails", async () => {
  const user = { id: "u1", user_metadata: { display_name: "Sam" } };
  const db = fakeDb([{ id: "u1", display_name: null }], { failList: true });
  assert.deepEqual(await repairMissingName(db, user), { skipped: true });
  assert.equal(db.rows[0].display_name, null, "nothing was saved, so the next sign-in tries again");
  const ok = fakeDb([{ id: "u1", display_name: null }]);
  assert.deepEqual(await repairMissingName(ok, user), { saved: "Sam" });
});
