import { test } from "node:test";
import assert from "node:assert/strict";
import { invitePath, checkInvite, isAlreadyStaff, checkChange, staffState, checkPassword, hasInviteLink, normalizeEmail, needsInviteAgain, isListedAdmin, checkSelfInvite, retryAllowed, removeStaffAccess, readAccount, OFFER_CLEARED, sessionOpenedByLink, openRecoveryLink, isTransientAuthError, retryCookieFor } from "./staffUsers.js";
import { pendingStaffRole } from "./playerAuth.js";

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


// PP-86: Remove Access, against a made-up client (never the live database).
function fake({ account, getError, clearError, clearSticks = true, deleteError, rowStays = false, readRowError } = {}) {
  const state = { rows: ["u1"], account: account === undefined ? { id: "u1", email: "sam@example.com", app_metadata: { pending_staff_role: "admin", pending_staff_at: "t", keep: 1 } } : account, calls: [] };
  const supabase = {
    auth: { admin: {
      getUserById: async () => (getError ? { data: null, error: getError } : { data: { user: state.account }, error: null }),
      updateUserById: async (_id, { app_metadata }) => {
        state.calls.push("update");
        if (clearError) return { error: clearError };
        if (clearSticks) {
          // Like Supabase: merge the sent fields into the notes; a null deletes the field.
          const merged = { ...state.account.app_metadata };
          for (const [k, v] of Object.entries(app_metadata)) { if (v === null) delete merged[k]; else merged[k] = v; }
          state.account = { ...state.account, app_metadata: merged };
        }
        return { error: null };
      },
    } },
    from: () => ({
      delete: () => ({ eq: async () => { state.calls.push("delete"); if (deleteError) return { error: deleteError }; if (!rowStays) state.rows = []; return { error: null }; } }),
      select: () => ({ eq: () => ({ maybeSingle: async () => (readRowError ? { data: null, error: readRowError } : { data: state.rows.length ? { user_id: "u1" } : null, error: null }) }) }),
    }),
  };
  return { supabase, state };
}
const run = (f, setting) => removeStaffAccess({ supabase: f.supabase, targetId: "u1", adminEmailsSetting: setting });

test("removeStaffAccess: an account that cannot be read removes nothing", async () => {
  const f = fake({ getError: { message: "boom" } });
  const r = await run(f);
  assert.match(r.error, /Nothing was removed/);
  assert.deepEqual(f.state.calls, []);
  assert.deepEqual(f.state.rows, ["u1"]);
});

test("removeStaffAccess: an offer that cannot be withdrawn leaves the staff row", async () => {
  const f = fake({ clearError: { message: "nope" } });
  const r = await run(f);
  assert.match(r.error, /Nothing was removed.*still on the list/);
  assert.deepEqual(f.state.rows, ["u1"]);
  assert.ok(!f.state.calls.includes("delete"));
});

test("removeStaffAccess: an offer the read-back still shows leaves the staff row", async () => {
  const f = fake({ clearSticks: false });
  const r = await run(f);
  assert.match(r.error, /could not be confirmed/);
  assert.deepEqual(f.state.rows, ["u1"]);
  assert.ok(!f.state.calls.includes("delete"));
});

test("removeStaffAccess: offer withdrawn but the row stays says exactly that, and a second press finishes", async () => {
  const f = fake({ deleteError: { message: "locked" } });
  const r = await run(f);
  assert.match(r.error, /offer is withdrawn, but their staff row is still there.*again/);
  assert.equal(f.state.account.app_metadata.pending_staff_role, undefined);
  assert.deepEqual(f.state.rows, ["u1"]);
  assert.match((await run(fake({ rowStays: true }))).error, /still there/);
  // The last read-back failing is unknown, not "still there": say it was probably removed.
  const noOffer = (await run(fake({ account: { id: "u1", email: "sam@example.com", app_metadata: {} }, readRowError: { message: "x" } }))).error;
  assert.match(noOffer, /probably removed.*Reload the page/);
  assert.doesNotMatch(noOffer, /still there|Nothing was removed|offer is withdrawn/);
  const withOffer = (await run(fake({ readRowError: { message: "x" } }))).error;
  assert.match(withOffer, /probably removed.*offer is withdrawn.*Reload the page/);
  assert.doesNotMatch(withOffer, /still there|Nothing was removed/);
  // Second press: the offer is already gone and nothing fails.
  const again = fake({ account: { id: "u1", email: "sam@example.com", app_metadata: {} } });
  assert.equal((await run(again)).ok, true);
  assert.deepEqual(again.state.rows, []);
});

test("removeStaffAccess: no offer means the row is simply removed", async () => {
  const f = fake({ account: { id: "u1", email: "sam@example.com", app_metadata: {} } });
  const r = await run(f);
  assert.equal(r.ok, true);
  assert.match(r.message, /^Access removed/);
  assert.ok(!f.state.calls.includes("update"));
  assert.deepEqual(f.state.rows, []);
});

test("removeStaffAccess: an offer is withdrawn (other fields kept) and the row removed", async () => {
  const f = fake();
  const r = await run(f);
  assert.equal(r.ok, true);
  assert.deepEqual(f.state.account.app_metadata, { keep: 1 });
  assert.deepEqual(f.state.calls, ["update", "delete"]);
  assert.deepEqual(f.state.rows, []);
});

test("removeStaffAccess: no offer and the row cannot be deleted does not claim an offer was withdrawn", async () => {
  const f = fake({ account: { id: "u1", email: "sam@example.com", app_metadata: {} }, deleteError: { message: "locked" } });
  const r = await run(f);
  assert.match(r.error, /Nothing was removed.*Try again/);
  assert.doesNotMatch(r.error, /offer is withdrawn/);
  assert.deepEqual(f.state.rows, ["u1"]);
});

test("removeStaffAccess: an account that no longer exists has no offer, so the row is removed", async () => {
  const f = fake({ getError: { status: 404, code: "user_not_found", message: "User not found" } });
  const r = await run(f);
  assert.equal(r.ok, true);
  assert.deepEqual(f.state.rows, []);
});

test("removeStaffAccess: a STAFF_ADMIN_EMAILS admin is refused before anything is touched", async () => {
  const f = fake();
  const r = await run(f, "sam@example.com");
  assert.match(r.error, /STAFF_ADMIN_EMAILS/);
  assert.deepEqual(f.state.calls, []);
});

test("readAccount: a missing account is null, any other error is an error", async () => {
  assert.deepEqual(await readAccount(fake({ account: null }).supabase, "u1"), { account: null });
  assert.equal((await readAccount(fake({ getError: { message: "x" } }).supabase, "u1")).error, "x");
});

test("invitePath: the path for each kind of account (PP-123)", () => {
  const confirmed = { id: "a", email_confirmed_at: "2026-01-01T00:00:00Z" };
  const unconfirmed = { id: "b", email_confirmed_at: null };
  const player = { ...confirmed, app_metadata: { player: true } };
  assert.equal(invitePath({ existing: null, onStaff: false }), "new");
  assert.equal(invitePath({ existing: unconfirmed, onStaff: false }), "invite-again");
  assert.equal(invitePath({ existing: player, onStaff: false }), "emailed-link");
  assert.equal(invitePath({ existing: confirmed, onStaff: false }), "emailed-link"); // made any other way, or access taken away earlier
  assert.equal(invitePath({ existing: confirmed, onStaff: true }), "already-staff");
  assert.equal(invitePath({ existing: unconfirmed, onStaff: true }), "resend");
});

/** Merges app_metadata the way Supabase does: a field left out stays, a field sent as null is deleted. */
function mergeMetadata(current, sent) {
  const out = { ...current };
  for (const [key, value] of Object.entries(sent)) { if (value === null) delete out[key]; else out[key] = value; }
  return out;
}

test("OFFER_CLEARED: against a merging Supabase, the offer is gone and the account is no longer a player", () => {
  const before = { provider: "email", player: true, pending_staff_role: "editor", pending_staff_at: new Date().toISOString() };
  assert.equal(pendingStaffRole({ app_metadata: before }), "editor");
  const after = mergeMetadata(before, OFFER_CLEARED);
  assert.equal(pendingStaffRole({ app_metadata: after }), null);
  assert.equal("pending_staff_role" in after, false);
  assert.equal("pending_staff_at" in after, false);
  assert.equal(after.player, false);
  assert.equal(after.provider, "email");
  // Leaving the fields out (the old way) keeps the offer: this is what the merge rule does.
  const { pending_staff_role: _r, pending_staff_at: _t, ...rest } = before;
  assert.equal(pendingStaffRole({ app_metadata: mergeMetadata(before, { ...rest, player: false }) }), "editor");
});

test("sessionOpenedByLink: only a recent link sign-in, never a typed password", () => {
  const now = 10_000;
  assert.equal(sessionOpenedByLink({ amr: [{ method: "otp", timestamp: now - 60 }] }, now), true);
  assert.equal(sessionOpenedByLink({ amr: [{ method: "recovery", timestamp: now - 60 }] }, now), true);
  assert.equal(sessionOpenedByLink({ amr: [{ method: "password", timestamp: now - 60 }] }, now), false);
  assert.equal(sessionOpenedByLink({ amr: [{ method: "otp", timestamp: now - 5000 }, { method: "password", timestamp: now - 10 }] }, now), false); // newest wins
  assert.equal(sessionOpenedByLink({ amr: [{ method: "otp", timestamp: now - 5000 }] }, now), false); // too old
  assert.equal(sessionOpenedByLink({ amr: [{ method: "otp", timestamp: now + 500 }] }, now), false); // from the future
  for (const claims of [undefined, null, {}, { amr: [] }, { amr: "otp" }]) assert.equal(sessionOpenedByLink(claims, now), false);
});

// openRecoveryLink (PP-140): the link check shared by accepting a staff offer and resetting a password.
const NOW = 1_800_000_000;
function fakeSupabase({ otp, user, claims, userError = null, claimsError = null }) {
  return {
    auth: {
      verifyOtp: async () => otp,
      getUser: async () => ({ data: { user }, error: userError }),
      getClaims: async () => ({ data: { claims }, error: claimsError }),
    },
  };
}

test("a good link opens and names the account", async () => {
  const supabase = fakeSupabase({ otp: { data: { user: { id: "u1" } }, error: null } });
  assert.deepEqual(await openRecoveryLink({ supabase, tokenHash: "t", nowSeconds: NOW }), { id: "u1" });
});

test("a used link is refused with no retry cookie", async () => {
  const supabase = fakeSupabase({ otp: { data: {}, error: { message: "used" } }, user: { id: "u1" }, claims: { amr: [{ method: "recovery", timestamp: NOW - 30 }] } });
  assert.deepEqual(await openRecoveryLink({ supabase, tokenHash: "t", nowSeconds: NOW }), { invalid: true });
});

test("a used link is accepted for a retry by the session the link opened", async () => {
  const supabase = fakeSupabase({ otp: { data: {}, error: { message: "used" } }, user: { id: "u1" }, claims: { amr: [{ method: "recovery", timestamp: NOW - 30 }] } });
  assert.deepEqual(await openRecoveryLink({ supabase, tokenHash: "t", retryCookieValue: retryCookieFor("u1", "t"), nowSeconds: NOW }), { id: "u1" });
});

test("a used link is refused when the cookie names another account, or the session came from a typed password", async () => {
  const fromLink = { amr: [{ method: "recovery", timestamp: NOW - 30 }] };
  const typed = { amr: [{ method: "password", timestamp: NOW - 30 }] };
  const other = fakeSupabase({ otp: { data: {}, error: { message: "used" } }, user: { id: "u2" }, claims: fromLink });
  assert.deepEqual(await openRecoveryLink({ supabase: other, tokenHash: "t", retryCookieValue: retryCookieFor("u1", "t"), nowSeconds: NOW }), { invalid: true });
  const pw = fakeSupabase({ otp: { data: {}, error: { message: "used" } }, user: { id: "u1" }, claims: typed });
  assert.deepEqual(await openRecoveryLink({ supabase: pw, tokenHash: "t", retryCookieValue: retryCookieFor("u1", "t"), nowSeconds: NOW }), { invalid: true });
});

test("a used link is refused when the session and cookie are the same account but the link is a different one", async () => {
  const supabase = fakeSupabase({ otp: { data: {}, error: { message: "used" } }, user: { id: "u1" }, claims: { amr: [{ method: "recovery", timestamp: NOW - 30 }] } });
  assert.deepEqual(await openRecoveryLink({ supabase, tokenHash: "other-link", retryCookieValue: retryCookieFor("u1", "t"), nowSeconds: NOW }), { invalid: true });
});

test("a passing fault while checking the session on a retry is a retry, not a dead link", async () => {
  const used = { data: {}, error: { message: "used" } };
  const claims = { amr: [{ method: "recovery", timestamp: NOW - 30 }] };
  const cookie = retryCookieFor("u1", "t");
  const a = fakeSupabase({ otp: used, user: null, claims, userError: { status: 503, message: "x" } });
  assert.deepEqual(await openRecoveryLink({ supabase: a, tokenHash: "t", retryCookieValue: cookie, nowSeconds: NOW }), { retry: true });
  const b = fakeSupabase({ otp: used, user: { id: "u1" }, claims: null, claimsError: { name: "AuthRetryableFetchError", message: "x" } });
  assert.deepEqual(await openRecoveryLink({ supabase: b, tokenHash: "t", retryCookieValue: cookie, nowSeconds: NOW }), { retry: true });
});

test("a passing Supabase fault is a retry, not a dead link", async () => {
  for (const error of [{ name: "AuthRetryableFetchError", message: "x" }, { status: 429, message: "x" }, { status: 503, message: "x" }]) {
    const supabase = fakeSupabase({ otp: { data: {}, error }, user: { id: "u1" }, claims: { amr: [{ method: "recovery", timestamp: NOW - 30 }] } });
    assert.deepEqual(await openRecoveryLink({ supabase, tokenHash: "t", retryCookieValue: retryCookieFor("u1", "t"), nowSeconds: NOW }), { retry: true });
  }
  const expired = fakeSupabase({ otp: { data: {}, error: { status: 403, code: "otp_expired", message: "x" } }, user: null, claims: null });
  assert.deepEqual(await openRecoveryLink({ supabase: expired, tokenHash: "t", nowSeconds: NOW }), { invalid: true });
  assert.equal(isTransientAuthError(null), false);
});
