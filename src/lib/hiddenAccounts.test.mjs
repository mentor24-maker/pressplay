import test from "node:test";
import assert from "node:assert/strict";
import { isHiddenAccount, buildHiddenAccounts, hiddenKind, removalWarning, stateKey } from "./hiddenAccounts.js";

const acct = (id, email, extra = {}) => ({ id, email, created_at: "2026-01-01T00:00:00Z", ...extra });

test("an account with no staff row and no profile is hidden", () => {
  assert.equal(isHiddenAccount({ account: acct("a", "a@x.com"), hasProfile: false, staffIds: new Set(), adminEmails: [] }), true);
});

test("a player (has a profile) is never hidden, even with no staff row", () => {
  assert.equal(isHiddenAccount({ account: acct("a", "a@x.com"), hasProfile: true, staffIds: new Set(), adminEmails: [] }), false);
});

test("staff are never hidden, a person who is staff and a player stays out too", () => {
  assert.equal(isHiddenAccount({ account: acct("a", "a@x.com"), hasProfile: false, staffIds: new Set(["a"]), adminEmails: [] }), false);
  assert.equal(isHiddenAccount({ account: acct("a", "a@x.com"), hasProfile: true, staffIds: new Set(["a"]), adminEmails: [] }), false);
});

test("an admin through the STAFF_ADMIN_EMAILS setting is not hidden", () => {
  assert.equal(isHiddenAccount({ account: acct("a", "boss@x.com"), hasProfile: false, staffIds: new Set(), adminEmails: ["boss@x.com"] }), false);
});

test("a missing account is not hidden", () => {
  assert.equal(isHiddenAccount({ account: null, hasProfile: false, staffIds: new Set(), adminEmails: [] }), false);
});

test("buildHiddenAccounts lists only hidden accounts, oldest first", () => {
  const rows = buildHiddenAccounts({
    accounts: [
      acct("new", "new@x.com", { created_at: "2026-03-01T00:00:00Z" }),
      acct("old", "old@x.com", { created_at: "2026-01-01T00:00:00Z", last_sign_in_at: "2026-01-02T00:00:00Z" }),
      acct("player", "p@x.com"),
      acct("staff", "s@x.com"),
      acct("boss", "boss@x.com"),
    ],
    profileIds: new Set(["player"]),
    staffIds: new Set(["staff"]),
    adminEmails: ["boss@x.com"],
  });
  assert.deepEqual(rows.map((r) => r.id), ["old", "new"]);
  assert.equal(rows[0].email, "old@x.com");
  assert.equal(rows[0].lastSignIn, "2026-01-02T00:00:00Z");
});

test("buildHiddenAccounts with nothing returns an empty list", () => {
  assert.deepEqual(buildHiddenAccounts({}), []);
});

test("buildHiddenAccounts lists no one when the profile or staff lists are missing", () => {
  assert.deepEqual(buildHiddenAccounts({ accounts: [acct("a", "a@x.com")], staffIds: new Set() }), []);
  assert.deepEqual(buildHiddenAccounts({ accounts: [acct("a", "a@x.com")], profileIds: new Set() }), []);
});

const now = new Date().toISOString();

test("an account with a waiting staff invite is kind invite, and the warning says removing cancels it", () => {
  const a = acct("a", "a@x.com", { app_metadata: { pending_staff_role: "editor", pending_staff_at: now } });
  assert.equal(hiddenKind(a), "invite");
  assert.match(removalWarning("invite", false), /invite is waiting.*cancels/);
});

test("an expired invite is not counted as waiting", () => {
  const a = acct("a", "a@x.com", { app_metadata: { pending_staff_role: "editor", pending_staff_at: "2020-01-01T00:00:00Z" } });
  assert.equal(hiddenKind(a), "none");
});

test("an account marked as a player with no profile is kind unfinished", () => {
  const a = acct("a", "a@x.com", { app_metadata: { player: true } });
  assert.equal(hiddenKind(a), "unfinished");
  assert.match(removalWarning("unfinished", false), /not finished/);
});

test("a plain account is kind none with no warning", () => {
  assert.equal(hiddenKind(acct("a", "a@x.com")), "none");
  assert.equal(removalWarning("none", false), "");
});

test("saved play data adds a warning", () => {
  assert.match(removalWarning("none", true), /answers, points or badges/);
  assert.match(removalWarning("invite", true), /invite.*answers/);
});

test("the state key differs when the kind or the data changes", () => {
  assert.notEqual(stateKey("none", false), stateKey("invite", false));
  assert.notEqual(stateKey("none", false), stateKey("none", true));
});

test("buildHiddenAccounts carries each row's kind", () => {
  const rows = buildHiddenAccounts({
    accounts: [acct("a", "a@x.com", { app_metadata: { player: true } }), acct("b", "b@x.com")],
    profileIds: new Set(), staffIds: new Set(), adminEmails: [],
  });
  assert.deepEqual(rows.map((r) => r.kind).sort(), ["none", "unfinished"]);
});
