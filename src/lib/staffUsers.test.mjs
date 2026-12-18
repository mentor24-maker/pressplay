import { test } from "node:test";
import assert from "node:assert/strict";
import { checkInvite, isAlreadyStaff, checkChange, staffState, checkPassword, hasInviteLink, normalizeEmail, needsInviteAgain, isListedAdmin, checkSelfInvite, retryAllowed } from "./staffUsers.js";

const staff = [
  { user_id: "a1", role: "admin" },
  { user_id: "a2", role: "admin" },
  { user_id: "e1", role: "editor" },
];
const onlyAdmin = [{ user_id: "a1", role: "admin" }, { user_id: "e1", role: "editor" }];

test("checkInvite: needs a real email and a known role, and tidies the email", () => {
  assert.deepEqual(checkInvite({ email: "  New@Example.COM ", role: "editor" }), { ok: true, email: "new@example.com", role: "editor" });
  for (const email of ["", "nope", "a@b", "a b@c.com", undefined]) assert.equal(checkInvite({ email, role: "admin" }).ok, false, String(email));
  for (const role of ["", "owner", undefined]) assert.equal(checkInvite({ email: "a@b.com", role }).ok, false, String(role));
});

test("isAlreadyStaff: matches an email whatever its capitals", () => {
  const people = [{ email: "Sam@Example.com", role: "editor" }];
  assert.equal(isAlreadyStaff("sam@example.com ", people), true);
  assert.equal(isAlreadyStaff("other@example.com", people), false);
  assert.equal(isAlreadyStaff("", people), false);
  assert.equal(normalizeEmail(null), "");
});

test("checkChange: an admin may re-role or remove someone else", () => {
  assert.equal(checkChange({ actorId: "a1", targetId: "e1", newRole: "admin", staff }).ok, true);
  assert.equal(checkChange({ actorId: "a1", targetId: "e1", newRole: null, staff }).ok, true);
  assert.equal(checkChange({ actorId: "a1", targetId: "a2", newRole: "editor", staff }).ok, true);
});

test("checkChange: nobody changes or removes themselves", () => {
  for (const newRole of ["editor", null]) {
    const r = checkChange({ actorId: "a1", targetId: "a1", newRole, staff });
    assert.equal(r.ok, false);
    assert.match(r.error, /your own/);
  }
});

test("checkChange: the last admin cannot be removed or demoted", () => {
  // Someone not the actor, so only the last-admin rule applies: the actor is an email-listed admin with no row.
  for (const newRole of ["editor", null]) {
    const r = checkChange({ actorId: "listed", targetId: "a1", newRole, staff: onlyAdmin });
    assert.equal(r.ok, false);
    assert.match(r.error, /last admin/);
  }
  assert.equal(checkChange({ actorId: "listed", targetId: "a1", newRole: "editor", staff }).ok, true);
});

test("checkChange: refuses a stranger, a bad role and a no-op", () => {
  assert.equal(checkChange({ actorId: "a1", targetId: "zz", newRole: "editor", staff }).ok, false);
  assert.equal(checkChange({ actorId: "a1", targetId: "e1", newRole: "owner", staff }).ok, false);
  assert.equal(checkChange({ actorId: "a1", targetId: "e1", newRole: "editor", staff }).ok, false);
});

test("staffState: Invited until the first sign-in", () => {
  assert.equal(staffState({ last_sign_in_at: null }), "Invited");
  assert.equal(staffState(undefined), "Invited");
  assert.equal(staffState({ last_sign_in_at: "2026-12-18T10:00:00Z" }), "Active");
});

test("checkPassword: long enough and typed twice the same", () => {
  assert.equal(checkPassword("longenough1", "longenough1").ok, true);
  assert.equal(checkPassword("short", "short").ok, false);
  assert.equal(checkPassword("longenough1", "longenough2").ok, false);
  assert.equal(checkPassword(undefined, undefined).ok, false);
});

test("hasInviteLink: needs a token and type=invite", () => {
  assert.equal(hasInviteLink({ token_hash: "abc", type: "invite" }), true);
  for (const q of [{}, { token_hash: "abc" }, { type: "invite" }, { token_hash: "", type: "invite" }, { token_hash: "abc", type: "recovery" }, { token_hash: ["a"], type: "invite" }]) {
    assert.equal(hasInviteLink(q), false, JSON.stringify(q));
  }
});

test("needsInviteAgain: only an unconfirmed account is invited again", () => {
  assert.equal(needsInviteAgain({ id: "a", email_confirmed_at: null, last_sign_in_at: null }), true);
  assert.equal(needsInviteAgain({ id: "a" }), true);
  // made by hand in the dashboard: confirmed, never signed in -> cannot be invited again
  assert.equal(needsInviteAgain({ id: "a", email_confirmed_at: "2026-12-01T00:00:00Z", last_sign_in_at: null }), false);
  // link worked, password step failed: confirmed and signed in
  assert.equal(needsInviteAgain({ id: "a", email_confirmed_at: "2026-12-01T00:00:00Z", last_sign_in_at: "2026-12-01T00:00:00Z" }), false);
  assert.equal(needsInviteAgain(null), false);
});

test("isListedAdmin: matches STAFF_ADMIN_EMAILS case-insensitively", () => {
  assert.equal(isListedAdmin("Boss@X.com", "a@y.com, boss@x.com"), true);
  assert.equal(isListedAdmin("other@x.com", "boss@x.com"), false);
  assert.equal(isListedAdmin("boss@x.com", undefined), false);
  assert.equal(isListedAdmin("", "boss@x.com"), false);
});

test("checkSelfInvite: refuses the caller's own email", () => {
  assert.equal(checkSelfInvite("Me@x.com", " me@x.com ").ok, false);
  assert.equal(checkSelfInvite("me@x.com", "you@x.com").ok, true);
  assert.equal(checkSelfInvite(undefined, "you@x.com").ok, true);
});

test("retryAllowed: only the session the first try created", () => {
  assert.equal(retryAllowed("u1", "u1"), true);
  assert.equal(retryAllowed("u1", "u2"), false);
  assert.equal(retryAllowed(undefined, "u1"), false);
  assert.equal(retryAllowed("u1", undefined), false);
  assert.equal(retryAllowed("", ""), false);
});

