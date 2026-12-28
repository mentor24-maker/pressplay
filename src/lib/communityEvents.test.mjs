import test from "node:test";
import assert from "node:assert/strict";
import {
  mountainToInstant, checkEvent, checkLink, safeLink, ipBrake, saveEvent, listUpcoming, groupByDay, dayHeading, timeOfDay,
  listAll, setEventStatus, MAX_TITLE, MAX_PLACE, MAX_DESCRIPTION, MAX_LINK, MAX_PER_ADDRESS, MAX_PER_DAY,
} from "./communityEvents.js";

const NOW = new Date("2026-12-28T18:00:00Z"); // 11:00 AM Mountain, winter
const good = (extra = {}) => ({ title: "Farmers Market", when: "2026-12-30T19:30", place: "Main Street", description: "Local food and music.", link: "https://example.com/market", ...extra });

test("an evening event is already the next day in UTC, and is saved as the right instant", () => {
  const r = mountainToInstant("2026-12-30T19:30"); // winter: UTC-7
  assert.equal(r.instant.toISOString(), "2026-12-31T02:30:00.000Z");
});

test("winter time is 7 hours behind UTC", () => {
  assert.equal(mountainToInstant("2027-01-15T08:00").instant.toISOString(), "2027-01-15T15:00:00.000Z");
});

test("summer time is 6 hours behind UTC", () => {
  assert.equal(mountainToInstant("2027-07-04T12:00").instant.toISOString(), "2027-07-04T18:00:00.000Z");
});

test("the spring clock-change day: times before and after are fine, the skipped hour is refused", () => {
  // 2027-03-14: at 2:00 AM the clocks jump to 3:00 AM.
  assert.equal(mountainToInstant("2027-03-14T01:30").instant.toISOString(), "2027-03-14T08:30:00.000Z"); // still MST
  assert.equal(mountainToInstant("2027-03-14T03:30").instant.toISOString(), "2027-03-14T09:30:00.000Z"); // now MDT
  const skipped = mountainToInstant("2027-03-14T02:30");
  assert.equal(skipped.ok, false);
  assert.match(skipped.error, /not a real one/);
});

test("the autumn clock-change day: the repeated hour means its first time, and the day's end is still right", () => {
  // 2027-11-07: at 2:00 AM the clocks go back to 1:00 AM, so 1:30 happens twice.
  assert.equal(mountainToInstant("2027-11-07T01:30").instant.toISOString(), "2027-11-07T07:30:00.000Z"); // the first, MDT
  assert.equal(mountainToInstant("2027-11-07T08:00").instant.toISOString(), "2027-11-07T15:00:00.000Z"); // MST
  assert.equal(mountainToInstant("2027-11-07T23:59").instant.toISOString(), "2027-11-08T06:59:00.000Z");
});

test("a date that does not exist is refused", () => {
  for (const bad of ["", "tomorrow", "2026-02-30T10:00", "2026-13-01T10:00", "2026-12-30T25:00", "2026-12-30", null, 5]) assert.equal(mountainToInstant(bad).ok, false, String(bad));
});

test("a good event is accepted and trimmed, with the link kept", () => {
  const r = checkEvent(good({ title: "  Farmers   Market " }), NOW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { title: "Farmers Market", startsAt: "2026-12-31T02:30:00.000Z", place: "Main Street", description: "Local food and music.", link: "https://example.com/market" });
});

test("the link is optional", () => {
  assert.equal(checkEvent(good({ link: "  " }), NOW).value.link, null);
  assert.equal(checkEvent(good({ link: undefined }), NOW).value.link, null);
});

test("each missing field is refused in plain words", () => {
  for (const f of ["title", "when", "place", "description"]) {
    const r = checkEvent(good({ [f]: "   " }), NOW);
    assert.equal(r.ok, false, f);
    assert.match(r.error, /\S/);
  }
});

test("each over-long field is refused", () => {
  assert.equal(checkEvent(good({ title: "x".repeat(MAX_TITLE + 1) }), NOW).ok, false);
  assert.equal(checkEvent(good({ place: "x".repeat(MAX_PLACE + 1) }), NOW).ok, false);
  assert.equal(checkEvent(good({ description: "x".repeat(MAX_DESCRIPTION + 1) }), NOW).ok, false);
  assert.equal(checkEvent(good({ link: "https://example.com/" + "x".repeat(MAX_LINK) }), NOW).ok, false);
  assert.equal(checkEvent(good({ title: "x".repeat(MAX_TITLE) }), NOW).ok, true);
});

test("a past date is refused, and so is one more than a year ahead", () => {
  const past = checkEvent(good({ when: "2026-12-28T09:00" }), NOW);
  assert.equal(past.ok, false);
  assert.match(past.error, /passed/);
  const far = checkEvent(good({ when: "2028-12-30T09:00" }), NOW);
  assert.equal(far.ok, false);
  assert.match(far.error, /year/);
  assert.equal(checkEvent(good({ when: "2027-12-20T09:00" }), NOW).ok, true);
});

test("a link that is not http or https is refused", () => {
  for (const bad of ["javascript:alert(1)", "ftp://example.com", "data:text/html,hi", "example.com", "https://exa mple.com", "//example.com"]) {
    assert.equal(checkLink(bad).ok, false, bad);
    assert.equal(safeLink(bad), null, bad);
  }
  assert.equal(checkLink("http://example.com").ok, true);
  assert.equal(safeLink("https://example.com/a?b=1"), "https://example.com/a?b=1");
});

test("a mistyped or disguised link is refused", () => {
  for (const bad of ["https:/example.com", "https:example.com", "http:///example.com", "https://cityhall.gov@evil.example/x", "https://user:pw@example.com", "https://example.com\\evil"]) {
    assert.equal(checkLink(bad).ok, false, bad);
    assert.equal(safeLink(bad), null, bad);
  }
});

test("the description keeps its line breaks and the other fields do not", () => {
  const r = checkEvent(good({ description: "Doors 6 PM\r\nMusic   7 PM\n\n\n\nBring chairs", title: "A\nB" }), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.value.description, "Doors 6 PM\nMusic 7 PM\n\nBring chairs");
  assert.equal(r.value.title, "A B");
});

test("control characters are removed and text is never treated as HTML", () => {
  const r = checkEvent(good({ title: "A\u0000B\u0007<script>x</script>" }), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.value.title, "A B <script>x</script>"); // kept as text; the page draws it as text
});

test("the address brake allows five in ten minutes, then waits", () => {
  const brake = ipBrake();
  for (let i = 0; i < MAX_PER_ADDRESS; i++) assert.equal(brake.take("1.1.1.1", 1000 + i), true);
  assert.equal(brake.take("1.1.1.1", 2000), false);
  assert.equal(brake.take("2.2.2.2", 2000), true);
  assert.equal(brake.take("1.1.1.1", 1000 + 10 * 60 * 1000 + 10), true);
});

function fakeClient(handlers) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => { calls.push({ name, args }); return handlers.rpc(args); },
    from: (table) => {
      const q = { table, filters: [], order: [] };
      const api = {
        select: (cols) => { q.cols = cols; return api; },
        update: (patch) => { q.patch = patch; return api; },
        eq: (k, v) => { q.filters.push(["eq", k, v]); return api; },
        gte: (k, v) => { q.filters.push(["gte", k, v]); return api; },
        order: (k, o) => { q.order.push([k, o]); return api; },
        range: async (a, b) => { calls.push(q); return handlers.read(q, a, b); },
        then: (res, rej) => Promise.resolve(handlers.write(q)).then(res, rej),
      };
      return api;
    },
  };
}

test("saveEvent sends the Mountain day and the limit, and tells saved from full", async () => {
  const c = fakeClient({ rpc: () => ({ data: "saved" }) });
  const r = await saveEvent(c, checkEvent(good(), NOW).value, new Date("2026-12-31T05:00:00Z")); // 10 PM Dec 30 Mountain
  assert.deepEqual(r, { ok: true });
  assert.equal(c.calls[0].name, "save_community_event");
  assert.equal(c.calls[0].args.p_day, "2026-12-30");
  assert.equal(c.calls[0].args.p_max, MAX_PER_DAY);
  assert.deepEqual(await saveEvent(fakeClient({ rpc: () => ({ data: "full" }) }), checkEvent(good(), NOW).value), { ok: true, full: true });
});

test("a failed save says so without quoting what was typed", async () => {
  const c = fakeClient({ rpc: () => ({ error: { code: "23514", message: 'new row for relation violates check, Failing row contains (Farmers Market)' } }) });
  const r = await saveEvent(c, checkEvent(good(), NOW).value);
  assert.equal(r.ok, false);
  assert.match(r.error, /23514/);
  assert.doesNotMatch(r.error, /Farmers/);
  assert.equal((await saveEvent(fakeClient({ rpc: () => ({ data: null }) }), checkEvent(good(), NOW).value)).ok, false);
});

test("the public list asks for approved events from the start of today in Mountain time", async () => {
  const c = fakeClient({ read: () => ({ data: [{ id: 1, starts_at: "2026-12-28T20:00:00Z" }] }) });
  const r = await listUpcoming(c, NOW);
  assert.equal(r.rows.length, 1);
  const q = c.calls[0];
  assert.deepEqual(q.filters, [["eq", "status", "approved"], ["gte", "starts_at", "2026-12-28T07:00:00.000Z"]]);
});

test("an event stays until the end of its Mountain time day and is gone after midnight", async () => {
  // The cut-off moves to the next midnight at 07:00 UTC in winter.
  const at = async (iso) => { const c = fakeClient({ read: () => ({ data: [] }) }); await listUpcoming(c, new Date(iso)); return c.calls[0].filters[1][2]; };
  assert.equal(await at("2026-12-29T06:59:00Z"), "2026-12-28T07:00:00.000Z"); // 11:59 PM on Dec 28: events from 00:00 Dec 28 still listed
  assert.equal(await at("2026-12-29T07:01:00Z"), "2026-12-29T07:00:00.000Z"); // just after midnight: Dec 28 events are gone
  assert.equal(await at("2027-07-01T05:59:00Z"), "2027-06-30T06:00:00.000Z"); // summer: midnight is 06:00 UTC
  assert.equal(await at("2027-11-07T19:00:00Z"), "2027-11-07T06:00:00.000Z"); // noon on the fall-back day
  assert.equal(await at("2027-03-14T18:00:00Z"), "2027-03-14T07:00:00.000Z"); // noon on the spring-forward day
});

test("a failed read is an error, never an empty list", async () => {
  const bad = await listUpcoming(fakeClient({ read: () => ({ error: { message: "relation does not exist", code: "42P01" } }) }), NOW);
  assert.equal(bad.error.code, "42P01");
  assert.equal(bad.rows, undefined);
  assert.ok((await listUpcoming(fakeClient({ read: () => ({ data: null }) }), NOW)).error);
  assert.ok((await listAll(fakeClient({ read: () => ({ error: { message: "x" } }) }))).error);
});

test("reads past 1,000 rows fetch every page", async () => {
  const page = (n) => Array.from({ length: n }, (_, i) => ({ id: i, starts_at: "2026-12-30T20:00:00Z" }));
  const c = fakeClient({ read: (_q, a) => ({ data: a === 0 ? page(1000) : page(5) }) });
  assert.equal((await listUpcoming(c, NOW)).rows.length, 1005);
});

test("events are grouped under their Mountain time day, an evening one with its own day", () => {
  const rows = [
    { id: 1, starts_at: "2026-12-30T17:00:00Z" }, // 10:00 AM Dec 30
    { id: 2, starts_at: "2026-12-31T02:30:00Z" }, // 7:30 PM Dec 30 (Dec 31 in UTC)
    { id: 3, starts_at: "2026-12-31T17:00:00Z" },
  ];
  const groups = groupByDay(rows);
  assert.deepEqual(groups.map((g) => [g.day, g.events.map((e) => e.id)]), [["2026-12-30", [1, 2]], ["2026-12-31", [3]]]);
  assert.equal(dayHeading("2026-12-30"), "Wednesday, December 30, 2026");
  assert.equal(timeOfDay("2026-12-31T02:30:00Z"), "7:30 PM");
  assert.equal(timeOfDay("2027-07-04T18:00:00Z"), "12:00 PM");
});

test("the admin list puts Waiting first, then the soonest", async () => {
  const rows = [
    { id: 1, status: "approved", starts_at: "2026-12-30T10:00:00Z" },
    { id: 2, status: "waiting", starts_at: "2027-01-05T10:00:00Z" },
    { id: 3, status: "waiting", starts_at: "2027-01-01T10:00:00Z" },
    { id: 4, status: "declined", starts_at: "2026-12-29T10:00:00Z" },
  ];
  const r = await listAll(fakeClient({ read: () => ({ data: rows }) }));
  assert.deepEqual(r.rows.map((e) => e.id), [3, 2, 4, 1]);
});

test("a decision is read back; a failed or missing one is an error", async () => {
  const ok = fakeClient({ write: () => ({ data: [{ id: 7, status: "approved" }] }) });
  assert.deepEqual(await setEventStatus(ok, "7", "approved"), { ok: true, status: "approved" });
  assert.equal(ok.calls.length, 0);
  assert.equal((await setEventStatus(fakeClient({ write: () => ({ data: [{ id: 7, status: "waiting" }] }) }), "7", "approved")).ok, false);
  assert.equal((await setEventStatus(fakeClient({ write: () => ({ data: [] }) }), "7", "declined")).ok, false);
  assert.equal((await setEventStatus(fakeClient({ write: () => ({ error: { message: "boom" } }) }), "7", "declined")).ok, false);
  assert.equal((await setEventStatus(ok, "abc", "approved")).ok, false);
  assert.equal((await setEventStatus(ok, "7", "waiting")).ok, false);
});

test("the database lets the public read approved events only, and only the server save one", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
  assert.match(sql, /alter table community_events enable row level security;/);
  assert.match(sql, /create policy "approved events are public" on community_events for select using \(status = 'approved'\);/);
  assert.match(sql, /revoke all on community_events from anon, authenticated;\s*grant select on community_events to anon, authenticated;/);
  assert.match(sql, /revoke all on function save_community_event\(text, timestamptz, text, text, text, date, integer\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function save_community_event\([^)]*\) to service_role;/);
  assert.doesNotMatch(sql.slice(sql.indexOf("create table if not exists community_events")), /\b(ip|ip_address|address)\s+(text|inet)/, "no internet address is stored");
});

test("the public page, the form and the admin page never log or draw submitted text as HTML", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
  for (const f of ["events/page.jsx", "events/EventForm.jsx", "admin/events/page.jsx", "admin/events/EventButtons.jsx"]) assert.doesNotMatch(read(f), /dangerouslySetInnerHTML/, f);
  for (const f of ["events/actions.js", "admin/events/actions.js"]) {
    for (const line of read(f).split("\n").filter((l) => /console\./.test(l))) assert.doesNotMatch(line, /\$\{(values|checked|formData|value)/, `${f} logs submitted text`);
  }
  assert.match(read("events/page.jsx"), /rel="nofollow noopener noreferrer"/);
  assert.match(read("events/page.jsx"), /createClient/, "the public page reads with the public key");
  assert.doesNotMatch(read("events/page.jsx"), /supabaseAdmin/);
});
