import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkSignup, parseSubmission, ipBrake, pageHasSignup, saveSubscriber, listSubscribers, removeSubscriber, sameSite,
  csvCell, csvTime, toCsv, tidyConsent, MAX_PER_DAY, MAX_BODY, CSV_HEADER,
} from "./subscribers.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const source = (f) => readFileSync(join(root, f), "utf8");

test("an address is required, must look like one, is at most 254 characters, and is saved in lower case", () => {
  assert.deepEqual(checkSignup({ email: "  Sam.Lee@Example.COM " }), { ok: true, value: { email: "sam.lee@example.com" } });
  assert.match(checkSignup({ email: "   " }).error, /Type your email/);
  assert.match(checkSignup({}).error, /Type your email/);
  assert.match(checkSignup({ email: 5 }).error, /Type your email/);
  for (const bad of ["sam", "sam@", "@example.com", "sam@example", "a b@example.com", "sam@@example.com"]) assert.match(checkSignup({ email: bad }).error, /does not look right/, bad);
  assert.equal(checkSignup({ email: `${"a".repeat(64)}@${"b".repeat(186)}.cc` }).ok, true, "254 exactly");
  assert.equal(checkSignup({ email: `${"a".repeat(64)}@${"b".repeat(187)}.cc` }).ok, false, "255");
  assert.equal(checkSignup({ email: "sam\u0000@example.com" }).value.email, "sam@example.com", "control characters are dropped");
});

test("the same address in any mix of capitals is the same saved address", () => {
  const a = checkSignup({ email: "Sam@Example.com" }).value.email;
  assert.equal(a, checkSignup({ email: "SAM@EXAMPLE.COM" }).value.email);
  assert.equal(a, checkSignup({ email: "sam@example.com" }).value.email);
});

test("a request body is a small JSON object; fields of the wrong type become empty", () => {
  assert.deepEqual(parseSubmission(JSON.stringify({ email: "a@b.cc", consent: "C", website: 4, page: "/p", extra: "ignored" })), { email: "a@b.cc", consent: "C", website: "", page: "/p" });
  for (const bad of ["", "{", "null", "[]", '"text"', undefined, 5, " ".repeat(MAX_BODY + 1)]) assert.equal(parseSubmission(bad), null, String(bad));
});

test("another site's request is refused", () => {
  assert.equal(sameSite("https://app.pressplay.today", "app.pressplay.today"), true);
  assert.equal(sameSite("https://evil.example", "app.pressplay.today"), false);
  assert.equal(sameSite(null, "app.pressplay.today"), false);
});

test("one address may try 5 times in 10 minutes, then is told to wait, and is let back in after the window", () => {
  const brake = ipBrake();
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(brake.take("1.2.3.4", t0 + i), true, `try ${i + 1}`);
  assert.equal(brake.take("1.2.3.4", t0 + 10), false);
  assert.equal(brake.take("5.6.7.8", t0 + 10), true);
  assert.equal(brake.take("1.2.3.4", t0 + 10 * 60 * 1000 + 100), true);
});

/** Just enough of the database client: every step returns itself, and awaiting gives `answer(call)`. */
function fakeDb(answer) {
  const calls = [];
  return { calls, from(table) {
    const call = { table }; calls.push(call);
    const q = new Proxy({}, { get: (_, k) => (k === "then" ? (ok, no) => Promise.resolve(answer(call)).then(ok, no) : (...a) => { call[k] = a; return q; }) });
    return q;
  } };
}
const pageRow = (blocks, slug = "signup-test") => ({ id: 1, slug, title: "Signup", status: "published", blocks });
const CONSENT = "By signing up, you agree that we may email you our newsletter.";
const block = { type: "newsletter", heading: "Get Our Newsletter", consent: CONSENT };

test("only a published page with a Newsletter Signup block takes signups", async () => {
  const ok = (blocks) => fakeDb(() => ({ data: pageRow(blocks), error: null }));
  assert.deepEqual(await pageHasSignup(ok([{ type: "heading", text: "Hi" }, block]), "/signup-test", CONSENT), { ok: true, slug: "signup-test", consent: CONSENT });
  assert.deepEqual(await pageHasSignup(ok([{ type: "heading", text: "Hi" }]), "/signup-test", CONSENT), { ok: false }, "no block");
  assert.deepEqual(await pageHasSignup(ok([{ type: "ask", heading: "Ask" }]), "signup-test", CONSENT), { ok: false }, "another kind of form");
  assert.deepEqual(await pageHasSignup(fakeDb(() => ({ data: null, error: null })), "/draft-page", CONSENT), { ok: false }, "a draft or missing page");
  const none = fakeDb(() => ({ data: null, error: null }));
  for (const bad of ["", "/", "../x", "A B", 7, null, "//evil"]) assert.deepEqual(await pageHasSignup(none, bad, CONSENT), { ok: false }, String(bad));
  assert.equal(none.calls.length, 0, "a malformed address never reaches the database");
  assert.match((await pageHasSignup(fakeDb(() => ({ data: null, error: { message: "down" } })), "/signup-test", CONSENT)).error, /down/);
});

test("the consent sentence must be the one the page shows now", async () => {
  const db = () => fakeDb(() => ({ data: pageRow([block]), error: null }));
  assert.equal((await pageHasSignup(db(), "/signup-test", `  ${CONSENT.replace(" you ", "   you ")} `)).ok, true, "spacing differences do not matter");
  assert.deepEqual(await pageHasSignup(db(), "/signup-test", "By signing up, you agree to anything."), { ok: false, stale: true });
  assert.deepEqual(await pageHasSignup(db(), "/signup-test", ""), { ok: false, stale: true });
  assert.deepEqual(await pageHasSignup(db(), "/signup-test", undefined), { ok: false, stale: true });
  assert.equal(tidyConsent("  a \n b  "), "a b");
  const two = fakeDb(() => ({ data: pageRow([block, { ...block, consent: "Other wording." }]), error: null }));
  assert.equal((await pageHasSignup(two, "/signup-test", "Other wording.")).consent, "Other wording.", "any of the page's blocks may match");
});

test("a signup is saved in one database step, stops at the day's limit of new addresses, and a failure never repeats the address", async () => {
  const rpc = (answer) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return answer; } }; };
  const value = { email: "sam@example.com" };
  const ok = rpc({ data: "saved", error: null });
  assert.deepEqual(await saveSubscriber(ok, value, "signup-test", CONSENT, new Date("2026-12-28T05:00:00Z")), { ok: true });
  assert.deepEqual(ok.calls, [["save_newsletter_subscriber", { p_email: "sam@example.com", p_page: "/signup-test", p_consent: CONSENT, p_day: "2026-12-27", p_max: MAX_PER_DAY }]]);
  assert.equal(MAX_PER_DAY, 500);
  assert.deepEqual(await saveSubscriber(rpc({ data: "full", error: null }), value, "signup-test", CONSENT), { ok: true, full: true });
  assert.equal((await saveSubscriber(rpc({ data: null, error: null }), value, "signup-test", CONSENT)).ok, false);
  const failed = await saveSubscriber(rpc({ data: null, error: { message: "Failing row contains (sam@example.com)", code: "23514" } }), value, "signup-test", CONSENT);
  assert.equal(failed.ok, false);
  assert.match(failed.error, /23514/);
  assert.doesNotMatch(failed.error, /sam@example\.com/);
});

test("the list reads every page of 1,000 rows, newest first, and a failed read (even part-way) is an error, not a short list", async () => {
  const row = (i) => ({ id: 3000 - i, email: `p${i}@example.com`, page: "/signup-test", consent: CONSENT, created_at: "2026-12-27T20:00:00Z" });
  const pages = (n) => (c) => ({ data: Array.from({ length: Math.max(0, Math.min(1000, n - c.range[0])) }, (_, i) => row(c.range[0] + i)), error: null });
  const db = fakeDb(pages(2500));
  const { rows } = await listSubscribers(db);
  assert.equal(rows.length, 2500, "past 1,000 rows");
  assert.deepEqual(db.calls[0].order, ["id", { ascending: false }]);
  assert.deepEqual(db.calls.map((c) => c.range), [[0, 999], [1000, 1999], [2000, 2999]]);
  assert.equal((await listSubscribers(fakeDb(pages(1000)))).rows.length, 1000, "exactly one full page asks for the next and finds it empty");
  assert.deepEqual(await listSubscribers(fakeDb(() => ({ data: [], error: null }))), { rows: [] });
  assert.deepEqual(await listSubscribers(fakeDb(() => ({ data: null, error: { message: "down", code: "42P01" } }))), { error: { message: "down", code: "42P01" } });
  assert.equal((await listSubscribers(fakeDb(() => ({ data: null, error: null })))).error.message, "no answer");
  const partway = fakeDb((c) => (c.range[0] === 0 ? pages(1000)(c) : { data: null, error: { message: "timed out" } }));
  assert.equal((await listSubscribers(partway)).error.message, "timed out");
  assert.equal((await listSubscribers(partway)).rows, undefined, "no rows come back with an error");
});

test("a removal deletes the row, reads the table back, and reports a failure or a leftover row without the address", async () => {
  const seq = (...answers) => fakeDb(() => answers.shift());
  const good = seq({ data: [{ id: 7 }], error: null }, { data: [], error: null });
  assert.deepEqual(await removeSubscriber(good, "7"), { ok: true });
  assert.equal(good.calls[0].delete.length, 0);
  assert.deepEqual(good.calls[0].eq, ["id", 7]);
  assert.deepEqual(good.calls[1].eq, ["id", 7], "read back");
  assert.match((await removeSubscriber(seq({ data: [], error: null }), 7)).error, /not removed/);
  assert.match((await removeSubscriber(seq({ data: null, error: { message: "down" } }), 7)).error, /down/);
  assert.match((await removeSubscriber(seq({ data: [{ id: 7 }], error: null }, { data: [{ id: 7 }], error: null }), 7)).error, /still on the list/);
  assert.match((await removeSubscriber(seq({ data: [{ id: 7 }], error: null }, { data: null, error: { message: "gone" } }), 7)).error, /check afterwards failed/);
  const never = seq();
  for (const id of ["x", 0, -1, 1.5, null, undefined]) assert.equal((await removeSubscriber(never, id)).ok, false, String(id));
  assert.equal(never.calls.length, 0, "a bad id never reaches the database");
});

test("CSV cells are quoted when needed and a leading = + - @ gets an apostrophe so a spreadsheet never runs it", () => {
  assert.equal(csvCell("plain@example.com"), "plain@example.com");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  assert.equal(csvCell("two\r\nlines"), '"two\r\nlines"');
  for (const lead of ["=", "+", "-", "@"]) assert.equal(csvCell(`${lead}SUM(A1)`), `'${lead}SUM(A1)`, lead);
  assert.equal(csvCell("=1,2"), `"'=1,2"`, "guarded and quoted");
  assert.equal(csvCell("\t=1"), "'\t=1");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
});

test("times in the download are Mountain time", () => {
  assert.equal(csvTime("2026-12-27T20:05:00Z"), "2026-12-27 13:05");
  assert.equal(csvTime("2026-07-01T06:00:00Z"), "2026-07-01 00:00", "midnight is 00, not 24");
  assert.equal(csvTime(null), "");
  assert.equal(csvTime("not a time"), "");
});

test("the download has a header, one row each, CRLF line ends, and opens as clean columns", () => {
  const rows = [
    { email: "a@example.com", created_at: "2026-12-27T20:05:00Z", page: "/signup-test", consent: "Yes, \"email\" me." },
    { email: "=cmd@example.com", created_at: "2026-12-26T20:05:00Z", page: "/other", consent: "Two\nlines" },
  ];
  const csv = toCsv(rows);
  assert.ok(csv.startsWith("\uFEFF"), "a byte-order mark so Excel reads UTF-8");
  assert.equal(csv, `\uFEFFEmail,Signed Up (Mountain Time),Page,Consent Wording\r\na@example.com,2026-12-27 13:05,/signup-test,"Yes, ""email"" me."\r\n'=cmd@example.com,2026-12-26 13:05,/other,"Two\nlines"\r\n`);
  assert.deepEqual(CSV_HEADER.length, 4);
  assert.equal(toCsv([]), "\uFEFFEmail,Signed Up (Mountain Time),Page,Consent Wording\r\n");
  const big = toCsv(Array.from({ length: 2500 }, (_, i) => ({ email: `p${i}@example.com`, created_at: "2026-12-27T20:05:00Z", page: "/p", consent: "C" })));
  assert.equal(big.split("\r\n").length, 2500 + 2, "every row, past 1,000, plus the header and the final line end");
});

test("the route checks the site, the trap, the page, the consent and both limits, and never logs an address", () => {
  const route = source("src/app/api/subscribe/route.js");
  assert.match(route, /sameSite\(request\.headers\.get\("origin"\)/);
  assert.match(route, /if \(sent\.website\) return reply\(200, \{ message: THANKS \}\)/, "the trap gets the ordinary thank-you and saves nothing");
  assert.ok(route.indexOf("sent.website") < route.indexOf("saveSubscriber("), "the trap is checked before any save");
  assert.match(route, /pageHasSignup\(supabase, sent\.page, sent\.consent\)/);
  assert.match(route, /found\.stale\) return reply\(409/, "a changed consent sentence asks the reader to reload");
  assert.match(route, /brake\.take\(address\)/);
  assert.ok(route.indexOf("brake.take") < route.indexOf("pageHasSignup("), "the brake runs before the page is read");
  assert.match(route, /saved\.full\) \{[^}]*reply\(429/);
  assert.match(route, /process\.env\.VERCEL_ENV === "preview"/);
  for (const line of route.split("\n").filter((l) => l.includes("console."))) {
    for (const [, inside] of line.matchAll(/\$\{([^}]*)\}/g)) assert.equal(inside, "saved.error", `a log line holds something other than the save's own error: ${line.trim()}`);
  }
  assert.doesNotMatch(route, /ip_address|insert\(/);
});

test("the library never logs, and its errors never hold an address", () => {
  assert.doesNotMatch(source("src/lib/subscribers.js"), /console\./);
  assert.doesNotMatch(source("src/app/admin/subscribers/actions.js"), /console\./);
  assert.doesNotMatch(source("src/app/admin/subscribers/export/route.js"), /console\./);
});

test("the schema keeps the table private, stores no internet address, keeps each address once and counts and saves in one locked step", () => {
  const sql = source("supabase/schema.sql");
  const table = /create table if not exists newsletter_subscribers \(([^;]*)\);/.exec(sql)[1];
  assert.doesNotMatch(table, /\bip\b|visitor|user_id|account/i);
  assert.match(table, /email = lower\(email\)/);
  assert.match(sql, /create unique index if not exists newsletter_subscribers_email_idx on newsletter_subscribers \(email\);/);
  assert.match(sql, /alter table newsletter_subscribers enable row level security;\s*revoke all on newsletter_subscribers from anon, authenticated;/);
  assert.match(sql, /revoke all on function save_newsletter_subscriber\([^)]*\) from public, anon, authenticated;\s*grant execute on function save_newsletter_subscriber\([^)]*\) to service_role;/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtextextended\('newsletter_subscribers:'/);
  const fn = /create or replace function save_newsletter_subscriber[\s\S]*?\$\$;/.exec(sql)[0];
  assert.ok(fn.indexOf("exists (select 1 from newsletter_subscribers") < fn.indexOf("'full'"), "an address already on the list succeeds before the day's limit is looked at");
  assert.doesNotMatch(fn, /do update|update newsletter_subscribers/, "a repeat signup leaves the first row unchanged");
});

test("the form is reachable by keyboard, has a labelled box, a trap, and the admin preview cannot send", () => {
  const form = source("src/components/NewsletterSignupForm.jsx");
  assert.match(form, /htmlFor=\{`\$\{id\}-e`\}/);
  assert.match(form, /type="email" required/);
  assert.match(form, /name="website" tabIndex=\{-1\}/);
  assert.match(form, /disabled=\{!canSend/);
  assert.match(form, /role="alert"/);
  assert.match(form, /consent, page/, "the browser sends the sentence it showed");
  assert.match(source("src/app/admin/pages/[id]/preview/page.jsx"), /canSend=\{false\}/);
  assert.match(source("src/components/PageBlocks.jsx"), /b\?\.type === "newsletter"/);
});

test("the admin side checks the admin role itself: the page, the removal and the download", () => {
  assert.match(source("src/app/admin/subscribers/page.jsx"), /adminGate\(\{ page: "subscribers"/);
  const actions = source("src/app/admin/subscribers/actions.js");
  assert.match(actions, /canSee\(role, "subscribers"\)/);
  assert.match(actions, /formData\.get\("confirm"\) !== "yes"/);
  const exp = source("src/app/admin/subscribers/export/route.js");
  assert.match(exp, /adminRefusal\(/);
  assert.match(exp, /canSee\(role, "subscribers"\)/);
  assert.match(exp, /"Cache-Control": "no-store"/);
  assert.match(exp, /if \(res\.error\) return text\(500/, "a failed read gives an error, never a short file");
  assert.ok(exp.indexOf("canSee(") < exp.indexOf("listSubscribers("), "the role is checked before anything is read");
});

test("Remove asks first, naming the address, and only the go-ahead submits (7.5)", () => {
  const t = source("src/app/admin/subscribers/SubscriberButtons.jsx");
  assert.match(t, /title=\{`Remove \$\{who \|\| "this subscriber"\}\?`\}/);
  assert.match(t, /<button ref=\{opener\} type="button" className="btn btn-sm btn-icon btn-danger"[^>]*onClick=\{\(\) => setAsking\(true\)\}/);
  assert.match(t, /\{asking && <input type="hidden" name="confirm" value="yes" \/>\}/);
  assert.match(t, /className="btn btn-danger"[^>]*>Remove Subscriber</);
  assert.match(t, /useReturnFocus\(pending\)/);
});
