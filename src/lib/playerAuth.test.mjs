import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRegistration, checkDisplayName, isNameTaken, neutralName, NAME_TAKEN_MESSAGE, checkLogin, isEmailTaken, playerName, isPlayerOnly, isPlayerAccount, pendingStaffRole, isStaffEmail, signupBrake, isWrongLogin, safeReturnPath, TOO_MANY_MESSAGE, hasSessionCookie, authCheckOutcome, checkPlayer, WRONG_LOGIN_MESSAGE, checkResetRequest, resetBrake, resetRequestOutcome, resetStage, EMAIL_TAKEN_MESSAGE, EMAIL_TAKEN_LEAD, TOO_MANY_RESETS_MESSAGE, MAX_RESETS_PER_IP } from "./playerAuth.js";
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
  assert.equal(playerName({ email: "sam@x.com" }, "Sam"), "Sam");
  assert.match(playerName({ id: "abc", email: "sam@x.com", user_metadata: { display_name: "Edited" } }), /^Player \d{4}$/); // editable metadata is ignored
  const nameless = playerName({ id: "abc", email: "sam@x.com" });
  assert.match(nameless, /^Player \d{4}$/);
  assert.equal(nameless, playerName({ id: "abc", email: "sam@x.com" }), "the same account always sees the same one");
  assert.ok(!nameless.includes("sam"), "no part of the email is shown");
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

test("a self-registered player on the staff email list is still not admin", () => {
  const squatter = { id: "p2", email: "boss@example.com", app_metadata: { player: true } };
  assert.equal(roleFor({ user: squatter, row: null, adminEmails: ["boss@example.com"] }), null);
  // an admin's invite gives a staff row, which still counts
  assert.equal(roleFor({ user: squatter, row: { role: "editor" }, adminEmails: [] }), "editor");
  // a real staff account (no player flag) on the list is admin as before
  assert.equal(roleFor({ user: { id: "a", email: "boss@example.com" }, row: null, adminEmails: ["boss@example.com"] }), "admin");
});

test("player flag and pending staff offer", () => {
  assert.equal(isPlayerAccount({ app_metadata: { player: true } }), true);
  assert.equal(isPlayerAccount({ user_metadata: { player: true } }), false);
  const now = Date.parse("2026-12-20T00:00:00Z");
  const fresh = "2026-12-18T00:00:00Z";
  assert.equal(pendingStaffRole({ app_metadata: { pending_staff_role: "editor", pending_staff_at: fresh } }, now), "editor");
  assert.equal(pendingStaffRole({ app_metadata: { pending_staff_role: "editor", pending_staff_at: "2026-12-01T00:00:00Z" } }, now), null); // older than 7 days
  assert.equal(pendingStaffRole({ app_metadata: { pending_staff_role: "editor" } }, now), null); // no time stamp
  assert.equal(pendingStaffRole({ app_metadata: { pending_staff_role: "root", pending_staff_at: fresh } }, now), null);
  assert.equal(pendingStaffRole({}), null);
});

test("players cannot register a staff email", () => {
  assert.equal(isStaffEmail(" Boss@Example.com ", "boss@example.com, b@x.com"), true);
  assert.equal(isStaffEmail("sam@example.com", "boss@example.com"), false);
  assert.equal(isStaffEmail("sam@example.com", undefined), false);
});

test("the sign-up brake", () => {
  assert.equal(signupBrake({ fromIp: 0, lastHour: 0 }), null);
  assert.equal(signupBrake({ fromIp: 5, lastHour: 0 }), TOO_MANY_MESSAGE);
  assert.equal(signupBrake({ fromIp: 0, lastHour: 60 }), TOO_MANY_MESSAGE);
});

test("only a real wrong password says so", () => {
  assert.equal(isWrongLogin({ status: 400, code: "invalid_credentials", message: "Invalid login credentials" }), true);
  assert.equal(isWrongLogin({ status: 400, code: "email_not_confirmed", message: "Email not confirmed" }), false);
  assert.equal(isWrongLogin({ status: 429, code: "over_request_rate_limit", message: "rate" }), false);
  assert.equal(isWrongLogin({ status: 500, message: "down" }), false);
});

test("sign-in only returns to a path on this site", () => {
  assert.equal(safeReturnPath("/daily-news-quiz"), "/daily-news-quiz");
  assert.equal(safeReturnPath("/fact-fiction-satire"), "/fact-fiction-satire");
  for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "evil", "", null, undefined, "/a?b=c", "/a:b"]) {
    assert.equal(safeReturnPath(bad), "/games", String(bad));
  }
  assert.equal(safeReturnPath("nope", "/"), "/");
});

test("the sign-in check tells signed out from Supabase being unavailable", () => {
  assert.equal(authCheckOutcome(null), "ok");
  assert.equal(authCheckOutcome({ name: "AuthSessionMissingError", status: 400, message: "Auth session missing!" }), "signed-out");
  assert.equal(authCheckOutcome({ status: 401, code: "bad_jwt", message: "invalid JWT" }), "signed-out");
  assert.equal(authCheckOutcome({ status: 403, message: "forbidden" }), "signed-out");
  assert.equal(authCheckOutcome({ name: "AuthRetryableFetchError", status: 0, message: "fetch failed" }), "unavailable");
  assert.equal(authCheckOutcome({ status: 429, message: "rate limit" }), "unavailable");
  assert.equal(authCheckOutcome({ status: 503, message: "down" }), "unavailable");
  assert.equal(authCheckOutcome({ message: "something odd" }), "unavailable");
});

test("checkPlayer reads a /api/player reply", async () => {
  const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  assert.deepEqual(await checkPlayer(reply(200, { name: "Sam" })), { status: "signed-in", name: "Sam", known: false });
  assert.deepEqual(await checkPlayer(reply(200, { name: null })), { status: "signed-out", name: null, known: false });
  assert.deepEqual(await checkPlayer(reply(200, { name: null, known: true })), { status: "signed-out", name: null, known: true });
  assert.equal((await checkPlayer(reply(200, { name: null, known: false }))).known, false);
  assert.equal((await checkPlayer(reply(200, { name: null, known: "yes" }))).known, false, "only true counts");
  assert.equal((await checkPlayer(reply(200, { name: "Sam", known: true }))).known, true);
  assert.equal((await checkPlayer(reply(503, { error: "unavailable" }))).status, "unavailable");
  assert.equal((await checkPlayer(reply(500, { name: null }))).status, "unavailable");
  assert.equal((await checkPlayer(reply(200, {}))).status, "unavailable");
  const notJson = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } });
  assert.equal((await checkPlayer(notJson)).status, "unavailable");
  const down = async () => { throw new TypeError("network"); };
  assert.equal((await checkPlayer(down)).status, "unavailable");
});

test("one display-name check: tidied, not blank, not too long, never an email address", () => {
  assert.deepEqual(checkDisplayName("  Sam   Lee "), { ok: true, name: "Sam Lee" });
  assert.match(checkDisplayName("   ").error, /display name/);
  assert.match(checkDisplayName("x".repeat(41)).error, /40/);
  assert.match(checkDisplayName("me@example.com").error, /email address/);
  assert.match(checkDisplayName("  Me@Example.COM ").error, /email address/);
  assert.equal(checkDisplayName("Sam @ home").ok, true, "an at sign alone is fine");
  assert.deepEqual(checkDisplayName("Samantha\u200B Lib"), { ok: true, name: "Samantha Lib" }, "a zero-width space is removed");
  assert.deepEqual(checkDisplayName("Samantha\u200BLib\u200B"), { ok: true, name: "SamanthaLib" });
  assert.match(checkDisplayName("\u200B\u200B").error, /display name/, "a name of only invisible characters is blank");
  assert.match(checkDisplayName("\u3164 \u2800").error, /display name/);
  assert.match(checkRegistration({ ...good, displayName: "me@example.com" }).error, /email address/, "registering uses the same check");
});

test("a name the database refused as taken is told apart from other failures", () => {
  assert.equal(isNameTaken({ code: "23505", message: 'duplicate key value violates unique constraint "profiles_display_name_unique"' }), true);
  assert.equal(isNameTaken({ code: "23505", message: 'duplicate key value violates unique constraint "profiles_pkey"' }), false);
  assert.equal(isNameTaken({ code: "42501", message: "profiles_display_name_unique" }), false);
  assert.equal(isNameTaken(null), false);
  assert.match(NAME_TAKEN_MESSAGE, /taken/);
});

test("a neutral name is Player and four digits", () => {
  assert.equal(neutralName(() => 0), "Player 1000");
  assert.equal(neutralName(() => 0.999999), "Player 9999");
});

test("other invisible characters are removed, and an accent typed two ways is one name", () => {
  assert.deepEqual(checkDisplayName("Sam\uFE0F"), { ok: true, name: "Sam" });
  assert.deepEqual(checkDisplayName("Sam\u034F"), { ok: true, name: "Sam" });
  assert.match(checkDisplayName("\uFE0F\uFE0F").error, /display name/);
  assert.equal(checkDisplayName("Jose\u0301").name, checkDisplayName("Jos\u00E9").name);
});

test("a reset request needs a well-formed email, tidied", () => {
  assert.deepEqual(checkResetRequest("  Ann@Example.com "), { ok: true, email: "ann@example.com" });
  assert.equal(checkResetRequest("nope").ok, false);
  assert.equal(checkResetRequest(null).ok, false);
});

test("the reset brake allows a few requests, then refuses", () => {
  assert.equal(resetBrake({ fromIp: MAX_RESETS_PER_IP - 1 }), null);
  assert.equal(resetBrake({ fromIp: MAX_RESETS_PER_IP }), TOO_MANY_RESETS_MESSAGE);
});

test("the reset page shows the password form only for a recovery link", () => {
  assert.equal(resetStage({ token_hash: "abc", type: "recovery" }), "choose");
  assert.equal(resetStage({ token_hash: "abc", type: "invite" }), "ask");
  assert.equal(resetStage({ token_hash: "", type: "recovery" }), "ask");
  assert.equal(resetStage({}), "ask");
});

test("the taken-email message says nothing was made and the typed password was not saved", () => {
  assert.ok(EMAIL_TAKEN_MESSAGE.startsWith(EMAIL_TAKEN_LEAD));
  assert.match(EMAIL_TAKEN_LEAD, /no new one was made/);
  assert.match(EMAIL_TAKEN_LEAD, /password you just typed was not saved/);
  assert.match(EMAIL_TAKEN_MESSAGE, /Sign in/);
  assert.match(EMAIL_TAKEN_MESSAGE, /reset it/);
});

test("a reset request answers 'sent' for any error only an existing account can cause", () => {
  assert.equal(resetRequestOutcome(null), "sent");
  assert.equal(resetRequestOutcome({ status: 429, code: "over_email_send_rate_limit" }), "sent");
  assert.equal(resetRequestOutcome({ status: 500, code: "unexpected_failure" }), "sent");
  assert.equal(resetRequestOutcome({ status: 400, code: "email_provider_disabled" }), "sent");
  // auth-js gives a 500 (a failed send) this name too, so the name alone decides nothing
  assert.equal(resetRequestOutcome({ name: "AuthRetryableFetchError", status: 500 }), "sent");
  // a hung mail server: Supabase times its send out and answers 504; only a real account causes a send
  assert.equal(resetRequestOutcome({ status: 504 }), "sent");
  assert.equal(resetRequestOutcome({ status: 524 }), "sent");
});

test("a reset request says 'not sent' only for errors an unknown address would cause too", () => {
  assert.equal(resetRequestOutcome({ name: "AuthRetryableFetchError", status: 0 }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 0, message: "fetch failed" }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 503 }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 502 }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 521 }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 522 }), "not-sent");
  assert.equal(resetRequestOutcome({ status: 429, code: "over_request_rate_limit" }), "not-sent");
});
