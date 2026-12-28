import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkQuestion, parseSubmission, ipBrake, pageHasForm, saveQuestion, listQuestions, setQuestionStatus, sameSite,
  MAX_PER_DAY, MAX_BODY, STATUSES, STATUS_LABELS,
} from "./readerQuestions.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const source = (f) => readFileSync(join(root, f), "utf8");

test("a question needs words, up to 1,000 characters; name and email are optional", () => {
  assert.deepEqual(checkQuestion({ question: "  Why is the bridge closed?  " }), { ok: true, value: { question: "Why is the bridge closed?", name: null, email: null } });
  assert.deepEqual(checkQuestion({ question: "Q", name: "  Sam   Lee ", email: " sam@example.com " }), { ok: true, value: { question: "Q", name: "Sam Lee", email: "sam@example.com" } });
  assert.match(checkQuestion({ question: "   " }).error, /Type your question/);
  assert.match(checkQuestion({}).error, /Type your question/);
  assert.match(checkQuestion({ question: 5 }).error, /Type your question/);
  assert.equal(checkQuestion({ question: "x".repeat(1000) }).ok, true);
  assert.match(checkQuestion({ question: "x".repeat(1001) }).error, /1,000/);
});

test("a name is at most 80 and an email at most 254 characters and must look like an address", () => {
  assert.equal(checkQuestion({ question: "Q", name: "n".repeat(80) }).ok, true);
  assert.match(checkQuestion({ question: "Q", name: "n".repeat(81) }).error, /80/);
  for (const bad of ["sam", "sam@", "@example.com", "sam@example", "a b@example.com", "sam@@example.com"]) assert.match(checkQuestion({ question: "Q", email: bad }).error, /email/, bad);
  assert.equal(checkQuestion({ question: "Q", email: `${"a".repeat(64)}@${"b".repeat(190)}.c` }).ok, false, "over 254");
  assert.equal(checkQuestion({ question: "Q", email: "" }).ok, true);
});

test("control characters are dropped, new lines kept, and a typed value is returned as plain text", () => {
  const out = checkQuestion({ question: "line one\r\nline\u0000 two<script>alert(1)</script>", name: "Sam\u0007" });
  assert.equal(out.value.question, "line one\nline two<script>alert(1)</script>");
  assert.equal(out.value.name, "Sam");
});

test("a request body is a small JSON object; fields of the wrong type become empty", () => {
  assert.deepEqual(parseSubmission(JSON.stringify({ question: "Q", name: 4, email: null, website: "x", page: "/ask", extra: "ignored" })), { question: "Q", name: "", email: "", website: "x", page: "/ask" });
  for (const bad of ["", "{", "null", "[]", '"text"', undefined, 5, " ".repeat(MAX_BODY + 1)]) assert.equal(parseSubmission(bad), null, String(bad));
});

test("another site's request is refused", () => {
  assert.equal(sameSite("https://app.pressplay.today", "app.pressplay.today"), true);
  assert.equal(sameSite("https://evil.example", "app.pressplay.today"), false);
  assert.equal(sameSite(null, "app.pressplay.today"), false);
});

test("one address may send 5 in 10 minutes, then is told to wait, and is let back in after the window", () => {
  const brake = ipBrake();
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(brake.take("1.2.3.4", t0 + i), true, `send ${i + 1}`);
  assert.equal(brake.take("1.2.3.4", t0 + 10), false);
  assert.equal(brake.take("5.6.7.8", t0 + 10), true, "another address is not held back");
  assert.equal(brake.take("1.2.3.4", t0 + 10 * 60 * 1000 + 100), true);
});

test("the brake forgets everyone when its memory fills, and keeps the current address", () => {
  const brake = ipBrake({ max: 1, keep: 3 });
  for (const a of ["a", "b", "c", "d"]) assert.equal(brake.take(a, 1), true);
  assert.equal(brake.take("e", 2), true);
  assert.equal(brake.take("e", 3), false, "the newest address was kept");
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
const pageRow = (blocks, slug = "ask-test") => ({ id: 1, slug, title: "Ask", status: "published", blocks });

test("only a published page carrying the block takes questions", async () => {
  const ask = { type: "ask", heading: "Ask the Newsroom" };
  assert.deepEqual(await pageHasForm(fakeDb(() => ({ data: pageRow([{ type: "heading", text: "Hi" }, ask]), error: null })), "/ask-test"), { ok: true, slug: "ask-test" });
  assert.deepEqual(await pageHasForm(fakeDb(() => ({ data: pageRow([{ type: "heading", text: "Hi" }]), error: null })), "/ask-test"), { ok: false });
  assert.deepEqual(await pageHasForm(fakeDb(() => ({ data: null, error: null })), "/not-a-page"), { ok: false });
  const none = fakeDb(() => ({ data: null, error: null }));
  for (const bad of ["", "/", "../x", "A B", 7, null, "//evil"]) assert.deepEqual(await pageHasForm(none, bad), { ok: false }, String(bad));
  assert.equal(none.calls.length, 0, "a malformed address never reaches the database");
  assert.match((await pageHasForm(fakeDb(() => ({ data: null, error: { message: "down" } })), "/ask-test")).error, /down/);
});

test("a question is saved in one database step, stops at the day's limit, and a failure never repeats what was typed", async () => {
  const rpc = (answer) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return answer; } }; };
  const value = { question: "Why?", name: null, email: "sam@example.com" };
  const ok = rpc({ data: "saved", error: null });
  assert.deepEqual(await saveQuestion(ok, value, "ask-test", new Date("2026-12-28T05:00:00Z")), { ok: true });
  assert.deepEqual(ok.calls, [["save_reader_question", { p_question: "Why?", p_name: null, p_email: "sam@example.com", p_page: "/ask-test", p_day: "2026-12-27", p_max: MAX_PER_DAY }]]);
  assert.equal(MAX_PER_DAY, 200);
  assert.deepEqual(await saveQuestion(rpc({ data: "full", error: null }), value, "ask-test"), { ok: true, full: true });
  assert.equal((await saveQuestion(rpc({ data: null, error: null }), value, "ask-test")).ok, false);
  const failed = await saveQuestion(rpc({ data: null, error: { message: 'Failing row contains (Why?, sam@example.com)', code: "23514" } }), value, "ask-test");
  assert.equal(failed.ok, false);
  assert.match(failed.error, /23514/);
  assert.doesNotMatch(failed.error, /sam@example\.com|Why\?/);
});

test("the inbox reads every page of 1,000 rows, newest first, and a failed read is an error, not an empty list", async () => {
  const row = (i) => ({ id: 2000 - i, question: `q${i}`, name: null, email: null, page: "/ask", status: "new", created_at: "2026-12-27T20:00:00Z" });
  const db = fakeDb((c) => ({ data: c.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => row(i)) : Array.from({ length: 50 }, (_, i) => row(1000 + i)), error: null }));
  const { rows } = await listQuestions(db);
  assert.equal(rows.length, 1050);
  assert.deepEqual(db.calls[0].order, ["id", { ascending: false }]);
  assert.deepEqual(db.calls.map((c) => c.range), [[0, 999], [1000, 1999]]);
  assert.deepEqual(await listQuestions(fakeDb(() => ({ data: [], error: null }))), { rows: [] });
  assert.deepEqual(await listQuestions(fakeDb(() => ({ data: null, error: { message: "down", code: "42P01" } }))), { error: { message: "down", code: "42P01" } });
  assert.equal((await listQuestions(fakeDb(() => ({ data: null, error: null })))).error.message, "no answer");
});

test("a status changes to each of the three values, is read back, and a failure or a mismatch is reported", async () => {
  assert.deepEqual(STATUSES, ["new", "following_up", "closed"]);
  assert.deepEqual(STATUS_LABELS, { new: "New", following_up: "Following Up", closed: "Closed" });
  for (const status of STATUSES) {
    const db = fakeDb(() => ({ data: [{ id: 7, status }], error: null }));
    assert.deepEqual(await setQuestionStatus(db, "7", status), { ok: true, status });
    assert.deepEqual(db.calls[0].update, [{ status }]);
    assert.deepEqual(db.calls[0].eq, ["id", 7]);
  }
  const untouched = fakeDb(() => ({ data: [], error: null }));
  assert.match((await setQuestionStatus(untouched, 7, "closed")).error, /not changed/);
  assert.match((await setQuestionStatus(fakeDb(() => ({ data: [{ id: 7, status: "new" }], error: null })), 7, "closed")).error, /not saved as Closed/);
  assert.match((await setQuestionStatus(fakeDb(() => ({ data: null, error: { message: "down" } })), 7, "closed")).error, /down/);
  const never = fakeDb(() => ({ data: [], error: null }));
  for (const [id, status] of [["x", "closed"], [0, "closed"], [7, "deleted"], [7, undefined]]) assert.equal((await setQuestionStatus(never, id, status)).ok, false);
  assert.equal(never.calls.length, 0, "a bad id or status never reaches the database");
});

test("the route checks the trap, the site, the page and both limits, and never logs what was typed", () => {
  const route = source("src/app/api/questions/route.js");
  assert.match(route, /sameSite\(request\.headers\.get\("origin"\)/);
  assert.match(route, /if \(sent\.website\) return reply\(200, \{ message: THANKS \}\)/, "the trap gets the ordinary thank-you and saves nothing");
  assert.ok(route.indexOf("sent.website") < route.indexOf("saveQuestion("), "the trap is checked before any save");
  assert.match(route, /pageHasForm\(supabase, sent\.page\)/);
  assert.match(route, /brake\.take\(address\)/);
  assert.match(route, /saved\.full\) \{[^}]*reply\(429/);
  for (const line of route.split("\n").filter((l) => l.includes("console."))) {
    for (const [, inside] of line.matchAll(/\$\{([^}]*)\}/g)) assert.equal(inside, "saved.error", `a log line holds something other than the save's own error: ${line.trim()}`);
  }
  assert.doesNotMatch(route, /ip_address|insert\(/);
});

test("the schema keeps the table private, stores no address, and counts and saves in one locked step", () => {
  const sql = source("supabase/schema.sql");
  const table = /create table if not exists reader_questions \(([^;]*)\);/.exec(sql)[1];
  assert.doesNotMatch(table, /\bip\b|visitor|user_id|account/i);
  assert.match(sql, /alter table reader_questions enable row level security;\s*revoke all on reader_questions from anon, authenticated;/);
  assert.match(sql, /revoke all on function save_reader_question\([^)]*\) from public, anon, authenticated;\s*grant execute on function save_reader_question\([^)]*\) to service_role;/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtextextended\('reader_questions:'/);
  assert.match(sql, /status in \('new', 'following_up', 'closed'\)/);
});

test("the form is reachable by keyboard, every box has a label, and the admin preview cannot send", () => {
  const form = source("src/components/AskNewsroomForm.jsx");
  for (const id of ["-q", "-n", "-e"]) assert.match(form, new RegExp(`htmlFor=\\{\`\\$\\{id\\}${id}\`\\}`));
  assert.match(form, /name="website" tabIndex=\{-1\}/);
  assert.match(form, /disabled=\{!canSend/);
  assert.match(form, /role="alert"/);
  assert.match(source("src/app/admin/pages/[id]/preview/page.jsx"), /canSend=\{false\}/);
  assert.match(source("src/components/PageBlocks.jsx"), /b\?\.type === "ask"/);
});
