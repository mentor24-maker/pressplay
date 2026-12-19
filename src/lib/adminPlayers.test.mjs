import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlocked, isPlayerAccount, buildPlayers, parseAction, stuck, isUserNotFound, successMessage } from "./adminPlayers.js";
import { canSee, menuFor, pageRefusal, ADMINS_ONLY_MESSAGE } from "./staffRole.js";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const acct = (id, email, extra = {}) => ({ id, email, created_at: "2026-12-01T00:00:00Z", ...extra });
const prof = (id, name, created) => ({ id, display_name: name, created_at: created });

test("isBlocked: only a ban that has not run out", () => {
  assert.equal(isBlocked({ banned_until: "2027-01-01T00:00:00Z" }, NOW), true);
  assert.equal(isBlocked({ banned_until: "2026-01-01T00:00:00Z" }, NOW), false);
  assert.equal(isBlocked({ banned_until: null }, NOW), false);
  assert.equal(isBlocked(null, NOW), false);
});

test("players are told from staff: a profile and no staff role", () => {
  const staffIds = new Set(["s1"]);
  const adminEmails = ["boss@x.com"];
  assert.equal(isPlayerAccount({ account: acct("p1", "p@x.com"), hasProfile: true, staffIds, adminEmails }), true);
  assert.equal(isPlayerAccount({ account: acct("s1", "s@x.com"), hasProfile: true, staffIds, adminEmails }), false, "staff row");
  assert.equal(isPlayerAccount({ account: acct("p2", "Boss@X.com"), hasProfile: true, staffIds, adminEmails }), false, "listed admin");
  assert.equal(isPlayerAccount({ account: acct("p3", "n@x.com"), hasProfile: false, staffIds, adminEmails }), false, "no profile");
  assert.equal(isPlayerAccount({ account: null, hasProfile: true, staffIds, adminEmails }), false);
});

test("buildPlayers: players only, newest first, with search and blocked flag", () => {
  const accounts = [
    acct("p1", "ann@x.com", { last_sign_in_at: "2026-12-10T00:00:00Z" }),
    acct("p2", "bob@x.com", { banned_until: "2099-01-01T00:00:00Z" }),
    acct("s1", "staff@x.com"),
    acct("n1", "noprofile@x.com"),
  ];
  const profiles = [prof("p1", "Ann", "2026-12-02T00:00:00Z"), prof("p2", "Bob", "2026-12-05T00:00:00Z"), prof("s1", "Staffer", "2026-12-06T00:00:00Z")];
  const args = { accounts, profiles, staffIds: new Set(["s1"]), adminEmails: [], now: NOW };
  const all = buildPlayers(args);
  assert.deepEqual(all.map((r) => r.id), ["p2", "p1"]);
  assert.equal(all[0].blocked, true);
  assert.equal(all[1].lastSignIn, "2026-12-10T00:00:00Z");
  assert.deepEqual(buildPlayers({ ...args, query: " ANN " }).map((r) => r.id), ["p1"]);
  assert.deepEqual(buildPlayers({ ...args, query: "bob@x" }).map((r) => r.id), ["p2"]);
  assert.deepEqual(buildPlayers({ ...args, query: "staff" }), []);
});

test("buildPlayers falls back to the start of the email when there is no display name", () => {
  const rows = buildPlayers({ accounts: [acct("p1", "zed@x.com")], profiles: [prof("p1", null, "2026-12-02T00:00:00Z")], staffIds: new Set(), adminEmails: [], now: NOW });
  assert.equal(rows[0].name, "zed");
});

test("parseAction and stuck", () => {
  assert.equal(parseAction("block"), "block");
  assert.equal(parseAction("delete"), null);
  assert.equal(stuck("remove", null), true);
  assert.equal(stuck("remove", { id: "p1" }), false);
  assert.equal(stuck("block", { banned_until: "2099-01-01T00:00:00Z" }, NOW), true);
  assert.equal(stuck("block", { banned_until: null }, NOW), false);
  assert.equal(stuck("unblock", { banned_until: null }, NOW), true);
  assert.equal(stuck("unblock", null, NOW), false);
  assert.match(successMessage("block"), /blocked/);
});

test("only admins may see the Players page", () => {
  assert.equal(canSee("admin", "players"), true);
  assert.equal(canSee("editor", "players"), false);
  assert.equal(pageRefusal("editor", "players"), ADMINS_ONLY_MESSAGE);
  const links = [["Players", "/admin/players", "players"], ["Pages", "/admin/pages", "pages"]];
  assert.equal(menuFor("editor", links).length, 1);
  assert.equal(menuFor("admin", links).length, 2);
});

test("a self-registered player whose email is on the admin list is still a player", () => {
  const account = acct("p9", "boss@x.com", { app_metadata: { player: true } });
  assert.equal(isPlayerAccount({ account, hasProfile: true, staffIds: new Set(), adminEmails: ["boss@x.com"] }), true);
});

test("only a 'no such user' answer counts as proof of a removal", () => {
  assert.equal(isUserNotFound({ status: 404, message: "User not found" }), true);
  assert.equal(isUserNotFound({ code: "user_not_found" }), true);
  assert.equal(isUserNotFound({ status: 500, message: "boom" }), false);
  assert.equal(isUserNotFound(null), false);
});
