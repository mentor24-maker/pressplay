import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRegistration, checkLogin, isEmailTaken, playerName, isPlayerOnly, hasSessionCookie, WRONG_LOGIN_MESSAGE } from "./playerAuth.js";
import { roleFor } from "./staffRole.js";

const good = { displayName: "  Sam  Lee ", email: " Sam@Example.com ", password: "longenough", again: "longenough" };

test("a good registration is cleaned up", () => {
  assert.deepEqual(checkRegistration(good), { ok: true, email: "sam@example.com", displayName: "Sam Lee" });
});

test("each bad registration says what is wrong", () => {
  assert.match(checkRegistration({ ...good, displayName: "  " }).error, /display name/);
  assert.match(checkRegistration({ ...good, displayName: "x".repeat(41) }).error, /40/);
  assert.match(checkRegistration({ ...good, email: "nope" }).error, /valid email/);
  assert.match(checkRegistration({ ...good, password: "short", again: "short" }).error, /at least 8/);
  assert.match(checkRegistration({ ...good, again: "different1" }).error, /do not match/);
});

test("sign-in checks", () => {
  assert.deepEqual(checkLogin({ email: " A@B.com ", password: "x" }), { ok: true, email: "a@b.com" });
  assert.equal(checkLogin({ email: "", password: "x" }).error, WRONG_LOGIN_MESSAGE);
  assert.equal(checkLogin({ email: "a@b.com", password: "" }).error, WRONG_LOGIN_MESSAGE);
});

test("recognises an email that is already registered", () => {
  assert.equal(isEmailTaken({ code: "email_exists", message: "x" }), true);
  assert.equal(isEmailTaken({ message: "A user with this email address has already been registered" }), true);
  assert.equal(isEmailTaken({ message: "boom" }), false);
  assert.equal(isEmailTaken(null), false);
});

test("the header name", () => {
  assert.equal(playerName({ email: "sam@x.com", user_metadata: { display_name: "Sam" } }), "Sam");
  assert.equal(playerName({ email: "sam@x.com" }), "sam");
  assert.equal(playerName(null), "");
});

test("a fresh player is not staff", () => {
  const player = { id: "p1", email: "sam@example.com" };
  const role = roleFor({ user: player, row: null, adminEmails: ["boss@example.com"] });
  assert.equal(role, null);
  assert.equal(isPlayerOnly(role), true);
  assert.equal(isPlayerOnly("editor"), false);
});

test("only a sign-in cookie triggers a refresh", () => {
  assert.equal(hasSessionCookie(["sb-abc-auth-token", "x"]), true);
  assert.equal(hasSessionCookie(["theme"]), false);
  assert.equal(hasSessionCookie(undefined), false);
});
