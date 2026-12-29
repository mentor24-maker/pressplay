import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { periodRange, parsePeriod, parseGame, loadStandings, loadViewer, GAME_FILTERS, pointsWord } from "./leaderboard.js";

const at = (iso) => Date.parse(iso);

test("the week runs Monday to Sunday in Mountain time", () => {
  // Wed 30 Dec 2026, midday Mountain
  assert.deepEqual(periodRange("week", at("2026-12-30T19:00:00Z")), { from: "2026-12-28", to: "2027-01-03" });
  // Monday itself starts its own week; Sunday still belongs to the week before
  assert.deepEqual(periodRange("week", at("2026-12-28T15:00:00Z")), { from: "2026-12-28", to: "2027-01-03" });
  assert.deepEqual(periodRange("week", at("2026-12-28T06:59:00Z")), { from: "2026-12-21", to: "2026-12-27" });
});

test("the week changes over at midnight Mountain time in winter (07:00 UTC) and summer (06:00 UTC)", () => {
  assert.equal(periodRange("week", at("2026-12-28T06:59:59Z")).from, "2026-12-21"); // 23:59:59 MST Sunday
  assert.equal(periodRange("week", at("2026-12-28T07:00:00Z")).from, "2026-12-28"); // 00:00 MST Monday
  assert.equal(periodRange("week", at("2026-07-13T05:59:59Z")).from, "2026-07-06"); // 23:59:59 MDT Sunday
  assert.equal(periodRange("week", at("2026-07-13T06:00:00Z")).from, "2026-07-13"); // 00:00 MDT Monday
});

test("the month changes over at midnight Mountain time, not UTC", () => {
  assert.deepEqual(periodRange("month", at("2026-12-31T20:00:00Z")), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(periodRange("month", at("2027-01-01T06:59:59Z")), { from: "2026-12-01", to: "2026-12-31" }); // still 31 Dec in Denver
  assert.deepEqual(periodRange("month", at("2027-01-01T07:00:00Z")), { from: "2027-01-01", to: "2027-01-31" });
  assert.deepEqual(periodRange("month", at("2026-02-10T12:00:00Z")), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(periodRange("month", at("2028-02-10T12:00:00Z")), { from: "2028-02-01", to: "2028-02-29" });
});

test("all time has no limits", () => {
  assert.deepEqual(periodRange("all"), { from: null, to: null });
});

test("a bad address value falls back to the defaults", () => {
  assert.equal(parsePeriod(undefined), "week");
  assert.equal(parsePeriod("year"), "week");
  assert.equal(parsePeriod(["all", "week"]), "all");
  assert.equal(parseGame("satire"), "satire");
  assert.equal(parseGame("poll"), "");
  assert.equal(parseGame(undefined), "");
  assert.equal(GAME_FILTERS[0].kind, "");
  assert.equal(GAME_FILTERS.length, 5);
});

const ME = "me";
const fake = (data, error = null) => ({ calls: [], rpc(name, args) { this.calls.push({ name, args }); return Promise.resolve({ data, error }); } });

test("the function is asked for the period, game, player and admin addresses", async () => {
  const db = fake([]);
  await loadStandings(db, { period: "month", kind: "predict", playerId: ME, adminEmails: ["a@x.com"], now: at("2026-12-30T19:00:00Z") });
  assert.equal(db.calls[0].name, "leaderboard_standings");
  assert.deepEqual(db.calls[0].args, { p_from: "2026-12-01", p_to: "2026-12-31", p_kind: "predict", p_limit: 50, p_player: ME, p_admin_emails: ["a@x.com"] });
  await loadStandings(db, { period: "all", playerId: ME });
  assert.equal(db.calls[1].args.p_kind, null);
  assert.equal(db.calls[1].args.p_from, null);
});

test("rows carry names and points only: no ids, ever", async () => {
  const db = fake([
    { place: 1, player_id: "u1", display_name: "Ada", points: 90, listed: true },
    { place: 2, player_id: ME, display_name: "Me", points: "80", listed: true },
  ]);
  const r = await loadStandings(db, { playerId: ME });
  assert.deepEqual(r.rows, [{ place: 1, name: "Ada", points: 90, me: false }, { place: 2, name: "Me", points: 80, me: true }]);
  assert.equal(r.mine, null);
  assert.equal(r.hidden, null);
  assert.ok(!JSON.stringify(r).includes("u1"));
  assert.ok(!JSON.stringify(r).includes("player_id"));
});

test("a player below the top is returned as their own row", async () => {
  const db = fake([
    { place: 1, player_id: "u1", display_name: "Ada", points: 90, listed: true },
    { place: 73, player_id: ME, display_name: "Me", points: 4, listed: true },
  ]);
  const r = await loadStandings(db, { playerId: ME });
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.mine, { place: 73, name: "Me", points: 4 });
});

test("a player who left the board gets their total and no place", async () => {
  const db = fake([
    { place: 1, player_id: "u1", display_name: "Ada", points: 90, listed: true },
    { place: null, player_id: ME, display_name: "Me", points: 12, listed: false },
  ]);
  const r = await loadStandings(db, { playerId: ME });
  assert.deepEqual(r.hidden, { points: 12 });
  assert.equal(r.rows.length, 1);
  assert.equal(r.mine, null);
});

test("a failed or empty reply is an error, never an empty board", async () => {
  assert.ok((await loadStandings(fake(null, { message: "down" }), { playerId: ME })).error);
  assert.ok((await loadStandings(fake(null), { playerId: ME })).error);
  assert.ok((await loadStandings(fake([{ place: "x", player_id: "u", display_name: "A", points: 1, listed: true }]), { playerId: ME })).error);
  assert.ok((await loadStandings(fake([{ place: 1, player_id: "u", display_name: "A", points: "many", listed: true }]), { playerId: ME })).error);
  assert.deepEqual((await loadStandings(fake([]), { playerId: ME })).rows, []);
});

test("points are counted with a singular", () => {
  assert.equal(pointsWord(1), "1 point");
  assert.equal(pointsWord(1200), "1,200 points");
});

test("a player who left the board is told so even with no points in the period (the database returns no row then)", async () => {
  const r = await loadStandings(fake([{ place: 1, player_id: "u1", display_name: "Ada", points: 90, listed: true }]), { playerId: ME, hidden: true });
  assert.deepEqual(r.hidden, { points: 0 });
  // when the database does return their row, its total wins
  const r2 = await loadStandings(fake([{ place: null, player_id: ME, display_name: "Me", points: 12, listed: false }]), { playerId: ME, hidden: true });
  assert.deepEqual(r2.hidden, { points: 12 });
  assert.equal((await loadStandings(fake([]), { playerId: ME })).hidden, null);
});

const table = (rows) => ({
  select() { return this; },
  eq(_c, v) { this.v = v; return this; },
  maybeSingle() { const row = rows.find((r) => (r.id ?? r.user_id) === this.v) ?? null; return Promise.resolve(rows.error ? { data: null, error: rows.error } : { data: row, error: null }); },
});
const viewerDb = ({ profiles = [], staff = [] } = {}) => ({ from: (t) => table(t === "profiles" ? profiles : staff) });
const USER = { id: ME, email: "me@x.com", app_metadata: {} };

test("a registered player is a player, and knows whether they left the board", async () => {
  assert.deepEqual(await loadViewer(viewerDb({ profiles: [{ id: ME, leaderboard_hidden: false }] }), { user: USER }), { player: true, hidden: false });
  assert.deepEqual(await loadViewer(viewerDb({ profiles: [{ id: ME, leaderboard_hidden: true }] }), { user: USER }), { player: true, hidden: true });
});

test("staff who also hold a player profile get the invitation, not the board", async () => {
  const db = viewerDb({ profiles: [{ id: ME, leaderboard_hidden: false }], staff: [{ user_id: ME, role: "editor" }] });
  assert.deepEqual(await loadViewer(db, { user: USER }), { player: false });
  // a listed admin address on a non-player account
  const listed = viewerDb({ profiles: [{ id: ME, leaderboard_hidden: false }] });
  assert.deepEqual(await loadViewer(listed, { user: USER, adminEmails: ["me@x.com"] }), { player: false });
  // ...but never a self-registered player (PP-60)
  const self = { ...USER, app_metadata: { player: true } };
  assert.equal((await loadViewer(listed, { user: self, adminEmails: ["me@x.com"] })).player, true);
});

test("no profile means no board, and a failed read is an error, never a quiet invitation", async () => {
  assert.deepEqual(await loadViewer(viewerDb(), { user: USER }), { player: false });
  const broken = [{ id: ME }]; broken.error = { message: "down" };
  assert.ok((await loadViewer(viewerDb({ profiles: broken }), { user: USER })).error);
  assert.ok((await loadViewer(viewerDb({ profiles: [{ id: ME }], staff: broken }), { user: USER })).error);
});

test("a tie goes to the day the points were earned, then the time they were saved (a late payment keeps its day)", () => {
  const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
  const fn = sql.slice(sql.indexOf("create or replace function leaderboard_standings"));
  assert.match(fn, /max\(e\.day\) as reached_day/);
  // the save time must come from the newest DAY's award, not the newest save time of any day
  assert.match(fn, /\(array_agg\(e\.created_at order by e\.day desc, e\.created_at desc\)\)\[1\] as reached/);
  assert.doesNotMatch(fn, /max\(e\.created_at\)/);
  assert.match(fn, /order by p\.points desc, p\.reached_day asc, p\.reached asc, p\.player_id/);
});
