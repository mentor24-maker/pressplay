import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ingestAll, resolveBodies, normalizeItem, GUID_BATCH, STORY_RETENTION_DAYS, STORY_ID_PAGE,
  FULL_COPY_BUDGET_MS, PAGE_TIME_NEEDED_MS, BODY_WRITE_BATCH, attentionScore, boostAttention, groupAndBoost,
  STORY_DELETE_BATCH,
  FUTURE_ALLOWANCE_HOURS, snippet,
} from "./ingest.js";
import { PAGE_ROWS } from "./events.js";
import { MAX_PAGES_PER_FEED, MAX_PAGE_ATTEMPTS_PER_FEED, FAILED_LINK_RETRY_HOURS, siteOfLink } from "./fullCopy.js";
import { fullCopyLines } from "./ingestReport.js";

const NOW = Date.parse("2026-11-09T18:00:00Z");
const LONG = "The council voted seven to two on Tuesday night. ".repeat(20).trim();

/** A parsed feed with two fresh items carrying full text. */
const parsedFeed = () => ({
  items: [1, 2].map((n) => ({
    title: `Story ${n}`,
    link: `https://news.example/s${n}`,
    guid: `g${n}`,
    isoDate: new Date(NOW - n * 36e5).toISOString(),
    contentSnippet: LONG,
    "content:encoded": `<p>${LONG}</p><p>Paragraph two of story ${n}.</p>`,
  })),
});

/**
 * A stand-in for the Supabase client that records every call. Queries chain
 * like the real one (select/delete, then filters) and run when awaited.
 * `kept` maps "games"/"predictions" to the story ids they point to, and
 * "todays_five" to the story guids it points to; `oldStories` is the
 * {id, guid} rows published before the clean-up's cutoff (a stories delete
 * reports one removed per id it names, or `removed` if given); `pageCap` caps rows per page the
 * way a server's max-rows setting would. `failedLinks` is the failed_links
 * table: upserts land in it and reads filter it, so one fake can serve two runs.
 */
function fakeSupabase({ stored = [], fail = {}, kept = {}, oldStories = [], removed = null, pageCap = Infinity, failedLinks = [] } = {}) {
  const calls = [];
  const from = (table) => {
    const q = { table, op: null, filters: [] };
    const run = () => {
      calls.push(q);
      if (fail[`${table}:${q.op}`]) return { error: { message: "boom" } };
      if (q.op === "delete" && table === "failed_links") {
        const before = failedLinks.length;
        failedLinks.splice(0, Infinity, ...failedLinks.filter((r) => !(r.failed_at < q.cutoff)));
        return { error: null, count: before - failedLinks.length };
      }
      if (q.op === "delete") return { error: null, count: table === "stories" ? (removed ?? q.vals.length) : 0 };
      if (table === "failed_links") return { data: failedLinks.filter((r) => q.vals.includes(r.url) && r.failed_at >= q.since).map((r) => ({ url: r.url })), error: null };
      if (table === "story_bodies") return { data: stored.filter((g) => q.vals.includes(g)).map((g) => ({ story_guid: g })), error: null };
      const [a, z] = q.range || [0, Infinity];
      if (table === "stories" && q.cols === "id,guid") return { data: oldStories.slice(a, Math.min(z + 1, a + pageCap)), error: null };
      const col = table === "todays_five" ? "story_guid" : "story_id";
      return { data: (kept[table] || []).slice(a, Math.min(z + 1, a + pageCap)).map((v) => ({ [col]: v })), error: null };
    };
    const b = {
      upsert: async (rows, opts) => {
        calls.push({ table, op: "upsert", rows, opts });
        if (fail[`${table}:upsert`]) return { error: { message: "boom" } };
        if (table === "failed_links") for (const r of rows) failedLinks.splice(0, Infinity, ...failedLinks.filter((x) => x.url !== r.url), r);
        return { error: null, count: rows.length };
      },
      select: (cols) => { q.op = "select"; q.cols = cols; return b; },
      delete: (opts) => { q.op = "delete"; q.opts = opts; return b; },
      in: (col, vals) => { q.vals = vals; return b; },
      lt: (col, cutoff) => { q.col = col; q.cutoff = cutoff; return b; },
      gte: (col, since) => { q.since = since; return b; },
      is: (col, value) => { (q.isFilters ||= []).push({ col, value }); return b; },
      not: (col, op, value) => { q.filters.push({ col, op, value }); return b; },
      order: (col) => { (q.order ||= []).push(col); return b; },
      range: (a, z) => { q.range = [a, z]; return b; },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };
    return b;
  };
  return { from, calls, failedLinks };
}

const noFetch = async () => { throw new Error("no page may be fetched"); };

test("with full copy off, stories are written as before and story_bodies only gets the clean-up", async () => {
  const sb = fakeSupabase();
  const feed = { name: "Wire", url: "u", category: "top", fullCopy: { allowed: false, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(res.written, 2);
  assert.deepEqual(res.errors, []);
  const ops = sb.calls.map((c) => `${c.table}:${c.op}`);
  assert.deepEqual(ops, ["story_bodies:delete", "games:select", "predictions:select", "todays_five:select", "stories:select", "stories:upsert"], "clean-up runs first; no old story, so no delete");
  assert.equal(sb.calls[0].cutoff, "2026-10-10T18:00:00.000Z");
  assert.deepEqual(res.fullCopy, { candidates: 0, stored: 0, deleted: 0, skippedForTime: 0, skippedRecentFailures: 0, failuresRecorded: 0, failed: [] });
});

test("a permitted feed stores full copy privately and the public row is unchanged", async () => {
  const sb = fakeSupabase();
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });

  const storiesUp = sb.calls.find((c) => c.table === "stories" && c.op === "upsert");
  const offRow = normalizeItem(parsedFeed().items[0], feed, NOW);
  assert.deepEqual(storiesUp.rows[0], offRow, "public row is exactly what it was before");
  for (const r of storiesUp.rows) {
    assert.ok(r.snippet.length <= 281, "snippet stays short");
    assert.equal(JSON.stringify(r).includes("Paragraph two"), false, "no full text in the public table");
  }

  const bodiesUp = sb.calls.find((c) => c.table === "story_bodies" && c.op === "upsert");
  assert.equal(bodiesUp.rows.length, 2);
  assert.equal(bodiesUp.rows[0].story_guid, "g1");
  assert.match(bodiesUp.rows[0].body, /Paragraph two of story 1\.$/);
  assert.equal(bodiesUp.rows[0].method, "feed");
  assert.equal(res.fullCopy.stored, 2);
  assert.equal(JSON.stringify(res.errors).includes("council"), false);
});

test("stories already stored are not fetched or written again", async () => {
  const sb = fakeSupabase({ stored: ["g1", "g2"] });
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "page" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(res.errors, []);
  assert.equal(sb.calls.some((c) => c.table === "story_bodies" && c.op === "upsert"), false);
});

test("a dry run fetches no article page and stores nothing", async () => {
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "page" } };
  const res = await ingestAll([feed], null, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(res.fetched, 2);
  assert.deepEqual(res.fullCopy, { candidates: 2, stored: 0, deleted: 0, skippedForTime: 0, skippedRecentFailures: 0, failuresRecorded: 0, failed: [] });
  assert.deepEqual(res.storyCleanUp, { removed: 0, failed: false }, "a dry run deletes no story");
});

test("page method: robots.txt refusal is reported by link, without any text", async () => {
  const sb = fakeSupabase();
  const fetchImpl = async (url) => url.endsWith("/robots.txt")
    ? { ok: true, status: 200, text: async () => "User-agent: PressPlayToday\nDisallow: /" }
    : (() => { throw new Error("page must not be fetched"); })();
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "page" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl, now: NOW });
  assert.equal(res.errors.length, 2);
  assert.match(res.errors[0], /^Partner: full copy for https:\/\/news\.example\/s1: robots\.txt does not allow it$/);
  assert.equal(res.fullCopy.stored, 0);
});

test("a teaser-length body is not stored as full copy", async () => {
  const sb = fakeSupabase();
  const short = { items: [{ title: "T", link: "https://n.example/t", guid: "t", isoDate: new Date(NOW).toISOString(), "content:encoded": "<p>Just a teaser.</p>" }] };
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => short, fetchImpl: noFetch, now: NOW });
  assert.equal(res.fullCopy.stored, 0);
  assert.match(res.errors[0], /too short/);
  assert.doesNotMatch(res.errors[0], /teaser\./);
});

test("an unusable setting is named and treated as off", async () => {
  const sb = fakeSupabase();
  const feed = { name: "Odd", url: "u", category: "top", fullCopy: { allowed: true, method: "scrape" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(res.written, 2);
  assert.match(res.errors[0], /^Odd: fullCopy\.method must be one of feed, page; full copy treated as off$/);
  assert.equal(res.fullCopy.candidates, 0);
});

test("a failed step is recorded, not reported as zero", async () => {
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const opts = { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW };

  const noStories = fakeSupabase({ fail: { "stories:upsert": true, "story_bodies:delete": true } });
  const a = await ingestAll([feed], noStories, opts);
  assert.deepEqual(a.fullCopy.failed, ["clean-up", "skipped (stories not saved)"]);
  assert.equal(noStories.calls.some((c) => c.table === "story_bodies" && c.op !== "delete"), false, "no full copy without its stories");

  const noWrite = fakeSupabase({ fail: { "story_bodies:upsert": true } });
  const b = await ingestAll([feed], noWrite, opts);
  assert.deepEqual(b.fullCopy.failed, ["write"]);
  assert.equal(b.fullCopy.stored, 0);
  assert.match(b.errors.join("\n"), /story_bodies write/);
});

test("the stored-already lookup goes in batches", async () => {
  const many = { items: Array.from({ length: GUID_BATCH + 5 }, (_, n) => ({
    title: `S${n}`, link: `https://news.example/${n}`, guid: `g${n}`,
    isoDate: new Date(NOW - 60e3).toISOString(), "content:encoded": `<p>${LONG}</p>`,
  })) };
  const sb = fakeSupabase();
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  await ingestAll([feed], sb, { parseFeed: async () => many, fetchImpl: noFetch, now: NOW });
  const reads = sb.calls.filter((c) => c.table === "story_bodies" && c.op === "select").map((c) => c.vals.length);
  assert.deepEqual(reads, [GUID_BATCH, 5]);
});

const pageHtml = (n) => `<article><p>${LONG}</p><p>Page ${n}.</p></article>`;
/** An article page the way a real server sends one: typed as HTML, its body a stream. */
const htmlReply = (url) => ({
  ok: true, status: 200,
  headers: { get: (h) => (h.toLowerCase() === "content-type" ? "text/html; charset=utf-8" : null) },
  body: new Response(pageHtml(url)).body,
});
const okRobots = { ok: true, status: 200, text: async () => "User-agent: *\nAllow: /" };
const pageFeed = (name) => ({ name, url: name, category: "top", fullCopy: { allowed: true, method: "page" } });
const items = (prefix, n, host = "news.example") => Array.from({ length: n }, (_, i) => ({
  title: `${prefix}${i}`, link: `https://${host}/${prefix}${i}`, guid: `${prefix}${i}`,
  isoDate: new Date(NOW - 60e3).toISOString(), contentSnippet: "teaser",
}));

test("a feed-method outlet with only a teaser (no content:encoded) stores nothing", async () => {
  const sb = fakeSupabase();
  // rss-parser puts <description> in `content`; a long teaser there must not pass as full copy.
  const teaserOnly = { items: [{ title: "T", link: "https://n.example/t", guid: "t", isoDate: new Date(NOW).toISOString(), content: LONG, contentSnippet: LONG }] };
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => teaserOnly, fetchImpl: noFetch, now: NOW });
  assert.equal(res.fullCopy.stored, 0);
  assert.equal(sb.calls.some((c) => c.table === "story_bodies" && c.op === "upsert"), false);
  assert.match(res.errors[0], /too short/);
});

test("failing links do not use up the stored-page budget, and a repeated guid is fetched once", async () => {
  const sb = fakeSupabase();
  const feedItems = [...items("bad", MAX_PAGES_PER_FEED), ...items("good", 3)];
  feedItems.push({ ...feedItems[MAX_PAGES_PER_FEED] }); // good0 listed twice
  const fetched = [];
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    fetched.push(url);
    return url.includes("/bad") ? { ok: false, status: 500 } : htmlReply(url);
  };
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: feedItems }), fetchImpl, now: NOW });
  const up = sb.calls.find((c) => c.table === "story_bodies" && c.op === "upsert");
  assert.deepEqual(up.rows.map((r) => r.story_guid), ["good0", "good1", "good2"], "stories behind the failing links are still stored");
  assert.equal(fetched.filter((u) => u.endsWith("/good0")).length, 1, "a repeated guid is fetched once");
  assert.equal(res.fullCopy.stored, 3);
});

test("page requests per feed stop at MAX_PAGE_ATTEMPTS_PER_FEED; robots refusals do not count", async () => {
  const sb = fakeSupabase();
  const feedItems = [...items("private", 10), ...items("bad", MAX_PAGE_ATTEMPTS_PER_FEED + 10)];
  let pageRequests = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return { ok: true, status: 200, text: async () => "User-agent: *\nDisallow: /private" };
    pageRequests++;
    return { ok: false, status: 503 };
  };
  await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: feedItems }), fetchImpl, now: NOW });
  assert.equal(pageRequests, MAX_PAGE_ATTEMPTS_PER_FEED);
});

test("two feeds on one outlet share one page-request budget and never fetch from it at once", async () => {
  const sb = fakeSupabase();
  let pageRequests = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    pageRequests++;
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 1));
    inFlight--;
    return { ok: false, status: 503 };
  };
  const parseFeed = async (u) => ({
    items: u === "Outlet News" ? items("a", MAX_PAGE_ATTEMPTS_PER_FEED, "www.Outlet.example") : items("b", MAX_PAGE_ATTEMPTS_PER_FEED, "outlet.example"),
  });
  const res = await ingestAll([pageFeed("Outlet News"), pageFeed("Outlet Politics")], sb, { parseFeed, fetchImpl, now: NOW });
  assert.equal(pageRequests, MAX_PAGE_ATTEMPTS_PER_FEED, "both feeds together stay within one outlet's budget");
  assert.equal(maxInFlight, 1, "one page at a time against that outlet");
  assert.ok(res.errors.length > 0 && res.errors.every((e) => /^Outlet (News|Politics): full copy for /.test(e)), "errors still start with the feed's name");
});

test("a full-text feed's stories do not use up the page cap of a page feed on the same outlet", async () => {
  const feedRows = Array.from({ length: MAX_PAGES_PER_FEED + 5 }, (_, i) => ({
    story_guid: `f${i}`, url: `https://outlet.example/f${i}`, source: "Outlet Wire", method: "feed", text: LONG,
  }));
  const pageRows = Array.from({ length: 5 }, (_, i) => ({
    story_guid: `p${i}`, url: `https://www.outlet.example/p${i}`, source: "Outlet News", method: "page", text: "",
  }));
  let pageRequests = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    pageRequests++;
    return htmlReply(url);
  };
  const { rows } = await resolveBodies([...feedRows, ...pageRows], { fetchImpl, now: NOW });
  assert.equal(rows.filter((r) => r.method === "feed").length, feedRows.length);
  assert.equal(pageRequests, pageRows.length, "the page feed still sends its page requests");
  assert.equal(rows.filter((r) => r.method === "page").length, pageRows.length);
});

test("a link with no host is not an outlet, so it falls back to its feed name", () => {
  assert.equal(siteOfLink("https://www.Outlet.example/a"), "outlet.example");
  for (const link of ["mailto:desk@outlet.example", "urn:uuid:1234", "data:text/plain,hi", "not a link"]) {
    assert.equal(siteOfLink(link), null, link);
  }
});

test("each feed's full copy is written as soon as that feed is done, not after every feed", async () => {
  const sb = fakeSupabase();
  let releaseSlow;
  const slowGate = new Promise((r) => { releaseSlow = r; });
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    if (url.includes("slow.example")) await slowGate;
    return htmlReply(url);
  };
  const parseFeed = async (u) => ({ items: u === "Fast" ? items("f", 2, "fast.example") : items("s", 2, "slow.example") });
  const run = ingestAll([pageFeed("Slow"), pageFeed("Fast")], sb, { parseFeed, fetchImpl, now: NOW });

  // Wait until the fast feed's rows land while the slow feed is still stuck.
  for (let i = 0; i < 50 && !sb.calls.some((c) => c.table === "story_bodies" && c.op === "upsert"); i++) await new Promise((r) => setTimeout(r, 5));
  const early = sb.calls.filter((c) => c.table === "story_bodies" && c.op === "upsert");
  assert.equal(early.length, 1, "the fast feed is saved before the slow one finishes");
  assert.deepEqual(early[0].rows.map((r) => r.source), ["Fast", "Fast"]);

  releaseSlow();
  const res = await run;
  assert.equal(sb.calls.filter((c) => c.table === "story_bodies" && c.op === "upsert").length, 2);
  assert.equal(res.fullCopy.stored, 4);
});

test("two feeds carrying the same story do not break the stories write", async () => {
  const sb = fakeSupabase();
  const a = { name: "A", url: "a", category: "top" };
  const b = { name: "B", url: "b", category: "top" };
  const res = await ingestAll([a, b], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const up = sb.calls.find((c) => c.table === "stories" && c.op === "upsert");
  assert.deepEqual(up.rows.map((r) => r.guid), ["g1", "g2"]);
  assert.equal(res.written, 2);
});

// ── One deadline for the whole full-copy step (PP-16) ──────────────────────
/** A fake clock, and pages that each take `stepMs` of it to arrive. */
function slowPages(stepMs) {
  let t = 1_000_000;
  const clock = () => t;
  const fetched = [];
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    fetched.push(url);
    t += stepMs;
    return htmlReply(url);
  };
  return { clock, fetchImpl, fetched, advance: (ms) => { t += ms; } };
}
const bodyWrites = (sb) => sb.calls.filter((c) => c.table === "story_bodies" && c.op === "upsert");

test("the full-copy deadline is well under the route's 60-second limit", () => {
  assert.ok(FULL_COPY_BUDGET_MS + PAGE_TIME_NEEDED_MS <= 50_000, "a page started just before the deadline still ends with room to spare");
  assert.ok(BODY_WRITE_BATCH > 0 && BODY_WRITE_BATCH <= 10);
});

test("with slow pages, no page starts once time is nearly up, and every page fetched is kept", async () => {
  const sb = fakeSupabase();
  const slow = slowPages(6_000); // each page takes 6 s of the fake clock
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("p", 12) }), fetchImpl: slow.fetchImpl, clock: slow.clock, now: NOW });
  // Pages start at 0, 6, 12, 18, 24 and 30 s (10 s still left); at 36 s only 4 s are left.
  const started = Math.floor((FULL_COPY_BUDGET_MS - PAGE_TIME_NEEDED_MS) / 6_000) + 1;
  assert.equal(slow.fetched.length, started);
  assert.equal(res.fullCopy.skippedForTime, 12 - started);
  const written = bodyWrites(sb).flatMap((c) => c.rows.map((r) => r.story_guid));
  assert.deepEqual(written, items("p", started).map((i) => i.guid), "every fetched page was written");
  assert.equal(res.fullCopy.stored, started);
  assert.deepEqual(res.fullCopy.failed, []);
  assert.equal(JSON.stringify(res.errors).includes("council"), false, "no article text in any error");
});

test("rows are written in small batches while the feed is still fetching", async () => {
  const sb = fakeSupabase();
  const slow = slowPages(1);
  let writesBeforeLastPage = null;
  const fetchImpl = async (url, opts) => {
    if (url.endsWith("/p11")) writesBeforeLastPage = bodyWrites(sb).length;
    return slow.fetchImpl(url, opts);
  };
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("p", 12) }), fetchImpl, clock: slow.clock, now: NOW });
  assert.deepEqual(bodyWrites(sb).map((c) => c.rows.length), [BODY_WRITE_BATCH, BODY_WRITE_BATCH, 12 - 2 * BODY_WRITE_BATCH]);
  assert.equal(writesBeforeLastPage, 2, "two batches were saved before the feed's last page was fetched");
  assert.equal(res.fullCopy.stored, 12);
  assert.equal(res.fullCopy.skippedForTime, 0);
});

test("feeds running side by side share the one deadline", async () => {
  const sb = fakeSupabase();
  const slow = slowPages(0);
  const parseFeed = async (u) => ({ items: u === "A" ? items("a", 3, "a.example") : items("b", 3, "b.example") });
  // Time runs out while both feeds are under way: the clock passes the deadline after the first pages.
  const fetchImpl = async (url, opts) => {
    const r = await slow.fetchImpl(url, opts);
    if (!url.endsWith("/robots.txt")) slow.advance(FULL_COPY_BUDGET_MS / 2);
    return r;
  };
  const res = await ingestAll([pageFeed("A"), pageFeed("B")], sb, { parseFeed, fetchImpl, clock: slow.clock, now: NOW });
  assert.equal(slow.fetched.length, 2, "one page per feed, then the shared deadline stops both");
  assert.equal(res.fullCopy.skippedForTime, 4);
  assert.equal(res.fullCopy.stored, 2);
});

test("full-text feeds send no page request, so the deadline does not hold them back", async () => {
  const sb = fakeSupabase();
  let reads = 0;
  const clock = () => (reads++ ? FULL_COPY_BUDGET_MS * 2 : 0); // past the deadline right after the run starts
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, clock, now: NOW });
  assert.equal(res.fullCopy.stored, 2);
  assert.equal(res.fullCopy.skippedForTime, 0);
});

test("a failed batch write says so and is not counted as stored; the other batches still land", async () => {
  const sb = fakeSupabase();
  const from = sb.from;
  let bodyUpserts = 0;
  sb.from = (table) => {
    const b = from(table);
    if (table !== "story_bodies") return b;
    const upsert = b.upsert;
    b.upsert = async (rows, opts) => (++bodyUpserts === 1
      ? (sb.calls.push({ table, op: "upsert", rows, opts }), { error: { message: "boom" } })
      : upsert(rows, opts));
    return b;
  };
  const slow = slowPages(1);
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("p", 7) }), fetchImpl: slow.fetchImpl, clock: slow.clock, now: NOW });
  assert.equal(bodyUpserts, 2);
  assert.deepEqual(res.fullCopy.failed, ["write"]);
  assert.equal(res.fullCopy.stored, 7 - BODY_WRITE_BATCH, "only the rows actually written are counted");
  assert.ok(res.errors.includes("supabase (story_bodies write, Partner): boom"));
});

// ── Old stories clean-up (PP-14) ───────────────────────────────────────────
const wire = { name: "Wire", url: "u", category: "top" };
const storyDeletes = (sb) => sb.calls.filter((c) => c.table === "stories" && c.op === "delete");

/** n old stories, ids from `from`, guids "old-<id>". */
const oldRows = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, guid: `old-${from + i}` }));
const deletedIds = (sb) => storyDeletes(sb).flatMap((c) => c.vals);

test("stories older than STORY_RETENTION_DAYS are deleted, with the right cutoff, and the count comes back", async () => {
  assert.equal(STORY_RETENTION_DAYS, 14);
  const sb = fakeSupabase({ oldStories: oldRows(37) });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const read = sb.calls.find((c) => c.table === "stories" && c.op === "select" && c.cols === "id,guid");
  assert.equal(read.col, "published_at");
  assert.equal(read.cutoff, "2026-10-26T18:00:00.000Z", "14 days before now");
  assert.deepEqual(read.order, ["id"], "paged in a steady order");
  const [del] = storyDeletes(sb);
  assert.equal(del.col, "published_at");
  assert.equal(del.cutoff, "2026-10-26T18:00:00.000Z", "each delete is still limited to old stories");
  assert.deepEqual(del.opts, { count: "exact" });
  assert.deepEqual(del.filters, [], "no keep list is ever sent to the database");
  assert.deepEqual(del.vals, oldRows(37).map((r) => r.id));
  assert.deepEqual(res.storyCleanUp, { removed: 37, failed: false });
  assert.deepEqual(res.errors, []);
});

test("with no old story, nothing is deleted and 0 is reported", async () => {
  const sb = fakeSupabase();
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(storyDeletes(sb).length, 0);
  assert.deepEqual(res.storyCleanUp, { removed: 0, failed: false });
});

test("a story a game or a prediction points to is never deleted", async () => {
  const sb = fakeSupabase({ kept: { games: [5, 9], predictions: [9, 12] }, oldStories: oldRows(14) });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(deletedIds(sb), [1, 2, 3, 4, 6, 7, 8, 10, 11, 13, 14]);
  for (const t of ["games", "predictions"]) {
    const read = sb.calls.find((c) => c.table === t);
    assert.equal(read.cols, "story_id");
    assert.deepEqual(read.filters, [{ col: "story_id", op: "is", value: null }]);
  }
  assert.equal(res.storyCleanUp.removed, 11);
});

test("the kept ids are read page by page until an empty page, even when the server caps a page", async () => {
  const games = Array.from({ length: STORY_ID_PAGE + 7 }, (_, i) => i + 1);
  const sb = fakeSupabase({ kept: { games }, oldStories: oldRows(STORY_ID_PAGE + 10), pageCap: 400 });
  await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const reads = sb.calls.filter((c) => c.table === "games");
  // Pages of 400, 400 and 207 rows, then an empty page ends it.
  assert.deepEqual(reads.map((c) => c.range[0]), [0, 400, 800, 1007]);
  assert.deepEqual(deletedIds(sb), [1008, 1009, 1010], "every game's story is kept");
});

test("the old stories are read page by page until an empty page, even when the server caps a page", async () => {
  const sb = fakeSupabase({ oldStories: oldRows(STORY_ID_PAGE + 5), pageCap: 300 });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const reads = sb.calls.filter((c) => c.table === "stories" && c.cols === "id,guid");
  assert.deepEqual(reads.map((c) => c.range[0]), [0, 300, 600, 900, 1005]);
  assert.equal(res.storyCleanUp.removed, STORY_ID_PAGE + 5);
});

test("old stories are deleted in batches, and the counts are added up", async () => {
  const n = STORY_DELETE_BATCH * 2 + 17;
  const sb = fakeSupabase({ oldStories: oldRows(n) });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(storyDeletes(sb).map((c) => c.vals.length), [STORY_DELETE_BATCH, STORY_DELETE_BATCH, 17]);
  assert.deepEqual(res.storyCleanUp, { removed: n, failed: false });
});

test("a failed delete is reported as FAILED, never as 0 removed", async () => {
  const sb = fakeSupabase({ oldStories: oldRows(3), fail: { "stories:delete": true } });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
  assert.ok(res.errors.includes("supabase (stories clean-up): boom"));
  assert.equal(res.written, 2, "the new stories are still saved");
});

test("if the games or predictions cannot be read, no story is deleted and the run says so", async () => {
  for (const table of ["games", "predictions"]) {
    const sb = fakeSupabase({ oldStories: oldRows(3), fail: { [`${table}:select`]: true } });
    const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
    assert.equal(storyDeletes(sb).length, 0, `nothing deleted when ${table} cannot be read`);
    assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
    assert.ok(res.errors.includes(`supabase (stories clean-up skipped, could not read ${table}): boom`));
    assert.equal(res.written, 2);
  }
});

// ── PP-24: a story picked for Today's Five is never cleaned up ─────────────

test("an old story picked for Today's Five is kept by the clean-up", async () => {
  const oldStories = [{ id: 1, guid: "pick-a" }, { id: 2, guid: "plain" }, { id: 5, guid: "gamed" }, { id: 7, guid: "pick-b" }];
  const sb = fakeSupabase({ kept: { games: [5], todays_five: ["pick-a", "pick-b", "pick-a"] }, oldStories });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const read = sb.calls.find((c) => c.table === "todays_five");
  assert.equal(read.op, "select");
  assert.equal(read.cols, "story_guid");
  assert.deepEqual(read.order, ["day", "slot"], "paged in a steady order");
  assert.deepEqual(deletedIds(sb), [2], "both the game's story and every picked story are kept");
  assert.deepEqual(res.storyCleanUp, { removed: 1, failed: false });
});

test("the picked guids are read page by page until an empty page", async () => {
  const picks = Array.from({ length: STORY_ID_PAGE + 3 }, (_, i) => `g-${i}`);
  const sb = fakeSupabase({ kept: { todays_five: picks }, oldStories: [{ id: 1, guid: "g-1002" }, { id: 2, guid: "g-x" }], pageCap: 600 });
  await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const reads = sb.calls.filter((c) => c.table === "todays_five");
  assert.deepEqual(reads.map((c) => c.range[0]), [0, 600, 1003]);
  assert.deepEqual(deletedIds(sb), [2], "the pick on the last page is kept too");
});

test("a year of picks with long-link guids never puts more than one batch into a request", async () => {
  // Five picks a day for a year, each guid a long article link (PP-24 review:
  // one list of them all was refused as "Request headers too large").
  const picks = Array.from({ length: 5 * 365 }, (_, i) => `https://news.example.com/2026/section/a-long-article-headline-slug-${i}?utm_source=rss&id=${i}`);
  const oldStories = [
    ...picks.map((guid, i) => ({ id: i + 1, guid })),
    ...oldRows(STORY_DELETE_BATCH + 50, 100000),
  ];
  const sb = fakeSupabase({ kept: { todays_five: picks }, oldStories });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const dels = storyDeletes(sb);
  assert.ok(dels.length > 1, "more than one batch was needed");
  for (const d of dels) {
    assert.ok(d.vals.length <= STORY_DELETE_BATCH, "no request names more than one batch");
    assert.deepEqual(d.filters, [], "no keep list rides in the request");
    assert.ok(d.vals.every((id) => id >= 100000), "no picked story is deleted");
  }
  assert.deepEqual(res.storyCleanUp, { removed: STORY_DELETE_BATCH + 50, failed: false });
});

test("if Today's Five cannot be read, no story is deleted and the run says so", async () => {
  const sb = fakeSupabase({ oldStories: oldRows(3), fail: { "todays_five:select": true } });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(storyDeletes(sb).length, 0, "nothing deleted");
  assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
  assert.ok(res.errors.includes("supabase (stories clean-up skipped, could not read todays_five): boom"));
  assert.equal(res.written, 2, "the new stories are still saved");
});

test("if the old stories cannot be read, nothing is deleted and the run says so", async () => {
  const sb = fakeSupabase({ fail: { "stories:select": true } });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(storyDeletes(sb).length, 0, "nothing deleted");
  assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
  assert.ok(res.errors.includes("supabase (stories clean-up skipped, could not read the old stories): boom"));
});

test("a delete that fails part-way says how many went before it stopped", async () => {
  let n = 0;
  const sb = fakeSupabase({ oldStories: oldRows(STORY_DELETE_BATCH + 1) });
  const from = sb.from;
  sb.from = (table) => {
    const b = from(table);
    if (table !== "stories") return b;
    const del = b.delete;
    b.delete = (opts) => (++n === 2 ? { ...b, in: () => ({ lt: () => ({ is: () => Promise.resolve({ error: { message: "boom" } }) }) }) } : del(opts));
    return b;
  };
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
  assert.ok(res.errors.includes(`supabase (stories clean-up): boom (${STORY_DELETE_BATCH} removed before it stopped)`));
});

// ── PP-56: a hidden story stays hidden and is never cleaned up ──────────────

test("the clean-up only reads and deletes stories that are not hidden", async () => {
  const sb = fakeSupabase({ oldStories: oldRows(3) });
  await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const read = sb.calls.find((c) => c.table === "stories" && c.op === "select" && c.cols === "id,guid");
  assert.deepEqual(read.isFilters, [{ col: "hidden_at", value: null }], "old stories are read only when hidden_at is empty");
  const [del] = storyDeletes(sb);
  assert.deepEqual(del.isFilters, [{ col: "hidden_at", value: null }], "each delete also refuses a hidden story");
});

test("a story upsert never carries hidden_at, so a re-fed hidden story stays hidden", async () => {
  const sb = fakeSupabase();
  await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const up = sb.calls.find((c) => c.table === "stories" && c.op === "upsert");
  assert.ok(up.rows.length > 0);
  for (const r of up.rows) assert.equal("hidden_at" in r, false);
});

// ── PP-19: attention counts how many outlets carry a story ──────────────────

test("attentionScore: freshness tops out at 80, each outlet beyond the first adds 5, at most 20", () => {
  for (const ageH of [0, 1, 6, 12, 30, 47]) {
    const at = new Date(NOW - ageH * 36e5);
    const base = Math.round(80 * Math.exp(-ageH / 12));
    assert.equal(attentionScore(at, NOW), base, `one outlet, ${ageH}h old`);
    assert.equal(attentionScore(at, NOW, 1), base);
    assert.equal(attentionScore(at, NOW, 2), Math.round(80 * Math.exp(-ageH / 12) + 5));
    assert.equal(attentionScore(at, NOW, 3), Math.round(80 * Math.exp(-ageH / 12) + 10));
    assert.equal(attentionScore(at, NOW, 5), Math.round(80 * Math.exp(-ageH / 12) + 20));
    assert.equal(attentionScore(at, NOW, 40), attentionScore(at, NOW, 5), "capped at 20 extra");
  }
  assert.equal(attentionScore(new Date(NOW), NOW, 99), 100, "never above 100");
  assert.equal(attentionScore(new Date(NOW + 5 * 36e5), NOW, 1), 80, "a future date counts as brand new");
  assert.equal(attentionScore(new Date(NOW - 10_000 * 36e5), NOW, 1), 0, "never below 0");
  assert.equal(attentionScore(new Date(NOW), NOW, 3) > attentionScore(new Date(NOW), NOW, 1), true, "fresh + 3 outlets never ties fresh + 1");
});

test("normalizeItem scores a new story with one outlet (it is in no event yet)", () => {
  const item = { title: "T", link: "https://x.example/a", isoDate: new Date(NOW - 2 * 36e5).toISOString() };
  assert.equal(normalizeItem(item, { name: "Wire", category: "top" }, NOW).attention, attentionScore(new Date(NOW - 2 * 36e5), NOW, 1));
});

/**
 * A stand-in Supabase holding `stories` rows and `story_events` links, for
 * the boost step. Updates change the stored rows, so a second run sees them.
 * `fail` keys: "stories:select", "story_events:select", "stories:update".
 */
function boostSupabase({ stories = [], links = [], fail = {} } = {}) {
  const calls = [];
  const rows = stories.map((s) => ({ ...s }));
  const from = (table) => {
    const q = { table, op: null };
    const run = () => {
      calls.push(q);
      if (fail[`${table}:${q.op}`]) return { error: { message: "boom" } };
      if (table === "stories" && q.op === "update") {
        const hit = rows.filter((r) => q.vals.includes(r.guid));
        for (const r of hit) Object.assign(r, q.patch);
        return { error: null, count: hit.length };
      }
      if (table === "stories") {
        const list = rows.filter((r) => r.published_at >= q.since)
          .sort((a, b) => a.published_at.localeCompare(b.published_at) || a.guid.localeCompare(b.guid));
        const [a, z] = q.range || [0, Infinity];
        return { data: list.slice(a, z + 1).map((r) => ({ ...r })), error: null };
      }
      if (table === "story_events") return { data: links.filter((l) => q.vals.includes(l.story_guid)), error: null };
      return { data: [], error: null };
    };
    const b = {
      select: (cols) => { q.op = "select"; q.cols = cols; return b; },
      update: (patch, opts) => { q.op = "update"; q.patch = patch; q.opts = opts; return b; },
      gte: (col, v) => { q.since = v; return b; },
      in: (col, vals) => { q.vals = vals; return b; },
      order: () => b,
      range: (a, z) => { q.range = [a, z]; return b; },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };
    return b;
  };
  return { from, calls, rows };
}

const iso = (hoursAgo) => new Date(NOW - hoursAgo * 36e5).toISOString();
const story = (guid, source, hoursAgo = 2, attention = attentionScore(new Date(NOW - hoursAgo * 36e5), NOW)) =>
  ({ guid, source, published_at: iso(hoursAgo), attention });

test("a story three outlets carry outranks an equally fresh story from one outlet", async () => {
  const sb = boostSupabase({
    stories: [story("a1", "AP"), story("a2", "BBC"), story("a3", "NPR"), story("solo", "AP")],
    links: [
      { story_guid: "a1", event_key: "E" }, { story_guid: "a2", event_key: "E" }, { story_guid: "a3", event_key: "E" },
      { story_guid: "solo", event_key: "solo" },
    ],
  });
  const before = sb.rows.find((r) => r.guid === "solo").attention;
  assert.equal(sb.rows.find((r) => r.guid === "a1").attention, before, "equal before the boost");

  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.failed, null);
  assert.deepEqual(res.errors, []);
  assert.equal(res.considered, 4);
  assert.equal(res.updated, 3, "the three covered stories, not the lone one");
  const get = (g) => sb.rows.find((r) => r.guid === g).attention;
  assert.equal(get("a1"), before + 10);
  assert.equal(get("solo"), before);
  assert.ok(get("a1") > get("solo"), "the widely covered story ranks higher");
});

test("three stories from the same outlet in one event get no boost (outlets, not stories, are counted)", async () => {
  const sb = boostSupabase({
    stories: [story("s1", "AP"), story("s2", "AP"), story("s3", "AP")],
    links: ["s1", "s2", "s3"].map((g) => ({ story_guid: g, event_key: "E" })),
  });
  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.failed, null);
  assert.equal(res.updated, 0);
  assert.equal(sb.calls.filter((c) => c.op === "update").length, 0, "nothing written");
  for (const r of sb.rows) assert.equal(r.attention, attentionScore(new Date(r.published_at), NOW, 1));
});

test("a story already holding the right score is not written again", async () => {
  const right = attentionScore(new Date(iso(3)), NOW, 2);
  const sb = boostSupabase({
    stories: [story("x1", "AP", 3, right), story("x2", "BBC", 3, 0), story("lone", "NPR", 5)],
    links: [{ story_guid: "x1", event_key: "E" }, { story_guid: "x2", event_key: "E" }],
  });
  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.updated, 1);
  const updates = sb.calls.filter((c) => c.op === "update");
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].vals, ["x2"], "only the story whose score changed");
  assert.deepEqual(updates[0].patch, { attention: right }, "only attention is written");

  const again = await boostAttention(sb, { now: NOW });
  assert.equal(again.updated, 0, "a second run writes nothing");
  assert.equal(sb.calls.filter((c) => c.op === "update").length, 1);
});

test("a story with no event yet counts as one outlet, and a stale frozen score is brought up to date", async () => {
  const sb = boostSupabase({ stories: [story("old", "AP", 20, 99)] });
  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.updated, 1);
  assert.equal(sb.rows[0].attention, attentionScore(new Date(iso(20)), NOW, 1));
});

const wireFeed = { name: "Wire", category: "top" };
const aheadItem = (ms) => ({ title: "T", link: "https://x.example/f", isoDate: new Date(NOW + ms).toISOString() });

test("the future-date allowance is 1 hour", () => {
  assert.equal(FUTURE_ALLOWANCE_HOURS, 1);
});

test("normalizeItem skips a story dated 1 day ahead", () => {
  assert.equal(normalizeItem(aheadItem(24 * 36e5), wireFeed, NOW), null);
});

test("normalizeItem keeps a story dated 5 minutes ahead, scored as brand new", () => {
  const row = normalizeItem(aheadItem(5 * 60e3), wireFeed, NOW);
  assert.ok(row, "kept");
  assert.equal(row.attention, attentionScore(new Date(NOW), NOW));
  assert.equal(row.published_at, new Date(NOW + 5 * 60e3).toISOString(), "the feed's date is stored as given");
});

test("normalizeItem keeps a story exactly at the allowance (1 hour ahead) and skips one at 1 hour 1 minute", () => {
  assert.ok(normalizeItem(aheadItem(FUTURE_ALLOWANCE_HOURS * 36e5), wireFeed, NOW), "1 hour ahead is kept");
  assert.equal(normalizeItem(aheadItem(FUTURE_ALLOWANCE_HOURS * 36e5 + 60e3), wireFeed, NOW), null, "1 hour 1 minute ahead is skipped");
});

test("boostAttention: a stored story 1 day ahead scores 0 and adds no coverage to its event", async () => {
  const sb = boostSupabase({
    stories: [story("future", "BBC", -24, 80), story("now", "AP", 2)],
    links: [{ story_guid: "future", event_key: "E" }, { story_guid: "now", event_key: "E" }],
  });
  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.failed, null);
  const get = (g) => sb.rows.find((r) => r.guid === g).attention;
  assert.equal(get("future"), 0, "clamped to 0, not left at the top");
  assert.equal(get("now"), attentionScore(new Date(iso(2)), NOW, 1), "no coverage points from the future-dated story");
  assert.equal(sb.rows.find((r) => r.guid === "future").published_at, iso(-24), "its date is not rewritten");

  const later = NOW + 24 * 36e5;
  await boostAttention(sb, { now: later });
  assert.equal(get("future"), attentionScore(new Date(iso(-24)), later, 2), "scored normally once its date arrives");
});

test("boostAttention: a stored story 5 minutes ahead is scored as brand new", async () => {
  const at = new Date(NOW + 5 * 60e3).toISOString();
  const sb = boostSupabase({
    stories: [{ guid: "soon", source: "AP", published_at: at, attention: 10 }, story("other", "BBC", 1)],
    links: [{ story_guid: "soon", event_key: "E" }, { story_guid: "other", event_key: "E" }],
  });
  await boostAttention(sb, { now: NOW });
  assert.equal(sb.rows.find((r) => r.guid === "soon").attention, attentionScore(new Date(NOW), NOW, 2));
  assert.equal(sb.rows.find((r) => r.guid === "other").attention, attentionScore(new Date(iso(1)), NOW, 2), "it still counts as an outlet");
});

test("the boost step reads only the event window, reads links in batches and pages through stories", async () => {
  const n = PAGE_ROWS + 30;
  const stories = Array.from({ length: n }, (_, k) => story(`g${String(k).padStart(5, "0")}`, k % 2 ? "AP" : "BBC", 1 + (k % 40)));
  stories.push(story("ancient", "AP", 200));
  const links = stories.map((s, k) => ({ story_guid: s.guid, event_key: `E${Math.floor(k / 2)}` })); // pairs: AP + BBC
  const sb = boostSupabase({ stories, links });
  const res = await boostAttention(sb, { now: NOW });
  assert.equal(res.failed, null);
  assert.equal(res.considered, n, "the story outside the window is not looked at");
  const reads = sb.calls.filter((c) => c.table === "stories" && c.op === "select");
  assert.equal(reads.length, 2, "two pages of stories");
  assert.equal(reads[0].since, new Date(NOW - 48 * 36e5).toISOString());
  for (const c of sb.calls.filter((c) => c.table === "story_events")) assert.ok(c.vals.length <= GUID_BATCH);
  for (const c of sb.calls.filter((c) => c.op === "update")) assert.ok(c.vals.length <= GUID_BATCH);
  assert.equal(sb.rows.find((r) => r.guid === "ancient").attention, stories.at(-1).attention, "outside the window: untouched");
  assert.ok(sb.rows.filter((r) => r.guid !== "ancient").every((r) => r.attention === attentionScore(new Date(r.published_at), NOW, 2)));
});

test("a failed read or write in the boost step names the step, never a bare 0", async () => {
  const base = () => ({
    stories: [story("a", "AP"), story("b", "BBC")],
    links: [{ story_guid: "a", event_key: "E" }, { story_guid: "b", event_key: "E" }],
  });
  for (const [key, step] of [["stories:select", "read stories"], ["story_events:select", "read links"], ["stories:update", "write scores"]]) {
    const res = await boostAttention(boostSupabase({ ...base(), fail: { [key]: true } }), { now: NOW });
    assert.equal(res.failed, step, key);
    assert.ok(res.errors.some((e) => e.includes(`attention ${step}`) && e.includes("boom")), `${key}: the error is listed`);
    assert.equal(res.updated, 0);
  }
  const thrown = await boostAttention({ from: () => { throw new Error("client gone"); } }, { now: NOW });
  assert.equal(thrown.failed, "step");
  assert.match(thrown.errors[0], /client gone/);
});

test("the boost runs right after event grouping, and is skipped when grouping failed", async () => {
  const order = [];
  const link = async () => { order.push("link"); return { considered: 2, linked: 2, newEvents: 1, errors: [], failed: null }; };
  const boost = async () => { order.push("boost"); return { considered: 2, updated: 2, errors: [], failed: null }; };
  const ok = await groupAndBoost({}, { now: NOW, link, boost });
  assert.deepEqual(order, ["link", "boost"]);
  assert.equal(ok.attention.updated, 2);

  order.length = 0;
  const badLink = async () => { order.push("link"); return { considered: 0, linked: 0, newEvents: 0, errors: ["x"], failed: "read stories" }; };
  const skipped = await groupAndBoost({}, { now: NOW, link: badLink, boost });
  assert.deepEqual(order, ["link"], "no boost after a failed grouping");
  assert.equal(skipped.events.failed, "read stories");
  assert.match(skipped.attention.failed, /^skipped/);
  assert.deepEqual(skipped.attention.errors, []);
});

// ── Failed and teaser links are left alone for a while (PP-18) ─────────────
const failedLinkCalls = (sb) => sb.calls.filter((c) => c.table === "failed_links");
/** Fetches pages, refusing any link in `forbidden` (the test fails if one is asked for). */
function pageFetcher({ forbidden = [], reply = htmlReply } = {}) {
  const fetched = [];
  const fetchImpl = async (url) => {
    if (url.endsWith("/robots.txt")) return okRobots;
    if (forbidden.some((f) => url === f)) throw new Error(`${url} was fetched while it should be skipped`);
    fetched.push(url);
    return reply(url);
  };
  return { fetchImpl, fetched };
}

test("a link whose page fetch failed is recorded and not fetched on the next run", async () => {
  assert.equal(FAILED_LINK_RETRY_HOURS, 24);
  const sb = fakeSupabase();
  const feedItems = items("p", 3);
  const bad = "https://news.example/p1";
  const first = pageFetcher({ reply: (url) => (url === bad ? { ok: false, status: 500 } : htmlReply(url)) });
  const a = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: feedItems }), fetchImpl: first.fetchImpl, now: NOW });
  assert.equal(a.fullCopy.failuresRecorded, 1);
  assert.deepEqual(sb.failedLinks, [{ url: bad, source: "Partner", reason: "HTTP 500", failed_at: new Date(NOW).toISOString() }]);

  // An hour later the good ones are stored; only the bad link is still a candidate.
  const second = pageFetcher({ forbidden: [bad] });
  const later = NOW + 36e5;
  const b = await ingestAll([pageFeed("Partner")], fakeSupabase({ stored: ["p0", "p2"], failedLinks: sb.failedLinks }),
    { parseFeed: async () => ({ items: feedItems }), fetchImpl: second.fetchImpl, now: later });
  assert.deepEqual(second.fetched, [], "the failed link was not asked for again");
  assert.equal(b.fullCopy.skippedRecentFailures, 1);
  assert.equal(b.fullCopy.failuresRecorded, 0);
  assert.deepEqual(b.fullCopy.failed, []);
});

test("a page that came back teaser-length is recorded and skipped the same way", async () => {
  const sb = fakeSupabase();
  const teaser = { ok: true, status: 200, headers: { get: () => "text/html" }, body: new Response("<article><p>Just a teaser.</p></article>").body };
  const first = pageFetcher({ reply: () => teaser });
  const a = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("t", 1) }), fetchImpl: first.fetchImpl, now: NOW });
  assert.equal(a.fullCopy.stored, 0);
  assert.equal(a.fullCopy.failuresRecorded, 1);
  assert.equal(sb.failedLinks[0].reason, "too short to be the full article, not stored");

  const second = pageFetcher({ forbidden: ["https://news.example/t0"] });
  const b = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("t", 1) }), fetchImpl: second.fetchImpl, now: NOW + 60e3 });
  assert.equal(b.fullCopy.skippedRecentFailures, 1);
});

test("once the wait has passed, the link is tried again and old rows are deleted", async () => {
  const bad = "https://news.example/p0";
  const sb = fakeSupabase({ failedLinks: [{ url: bad, source: "Partner", reason: "HTTP 500", failed_at: new Date(NOW).toISOString() }] });
  const again = pageFetcher();
  const later = NOW + (FAILED_LINK_RETRY_HOURS + 1) * 36e5;
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("p", 1) }), fetchImpl: again.fetchImpl, now: later });
  assert.deepEqual(again.fetched, [bad], "tried again after the wait");
  assert.equal(res.fullCopy.skippedRecentFailures, 0);
  assert.equal(res.fullCopy.stored, 1);
  const del = failedLinkCalls(sb).find((c) => c.op === "delete");
  assert.equal(del.cutoff, new Date(later - FAILED_LINK_RETRY_HOURS * 36e5).toISOString());
  assert.deepEqual(sb.failedLinks, [], "the expired row is gone");
});

test("skipped links do not use up the feed's page-request budget", async () => {
  const bads = items("bad", MAX_PAGE_ATTEMPTS_PER_FEED);
  const sb = fakeSupabase({ failedLinks: bads.map((i) => ({ url: i.link, source: "Partner", reason: "HTTP 503", failed_at: new Date(NOW - 36e5).toISOString() })) });
  const run = pageFetcher({ forbidden: bads.map((i) => i.link) });
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: [...bads, ...items("good", 3)] }), fetchImpl: run.fetchImpl, now: NOW });
  assert.equal(res.fullCopy.skippedRecentFailures, MAX_PAGE_ATTEMPTS_PER_FEED);
  assert.equal(run.fetched.length, 3, "the stories behind them are still fetched");
  assert.equal(res.fullCopy.stored, 3);
});

test("skipped links on one feed do not use up the page budget an outlet's other feed shares", async () => {
  const bads = items("bad", MAX_PAGE_ATTEMPTS_PER_FEED, "www.outlet.example");
  const goods = items("good", 3, "outlet.example");
  const sb = fakeSupabase({ failedLinks: bads.map((i) => ({ url: i.link, source: "Outlet News", reason: "HTTP 503", failed_at: new Date(NOW - 36e5).toISOString() })) });
  const run = pageFetcher({ forbidden: bads.map((i) => i.link) });
  const parseFeed = async (u) => ({ items: u === "Outlet News" ? bads : goods });
  const res = await ingestAll([pageFeed("Outlet News"), pageFeed("Outlet Politics")], sb, { parseFeed, fetchImpl: run.fetchImpl, now: NOW });
  assert.equal(siteOfLink(bads[0].link), siteOfLink(goods[0].link), "both feeds are one outlet");
  assert.equal(res.fullCopy.skippedRecentFailures, MAX_PAGE_ATTEMPTS_PER_FEED);
  assert.equal(run.fetched.length, 3, "the other feed's stories are still fetched");
  assert.equal(res.fullCopy.stored, 3);
});

test("a recorded row holds only link, outlet, reason and time; no page text anywhere", async () => {
  const sb = fakeSupabase();
  // Long enough to read, but each page is cut short by an HTTP error or robots.txt, or a teaser.
  const robots = { ok: true, status: 200, text: async () => "User-agent: *\nDisallow: /p1" };
  const fetchImpl = async (url) => (url.endsWith("/robots.txt") ? robots
    : url.endsWith("/p0") ? { ok: false, status: 404, text: async () => LONG }
      : { ok: true, status: 200, headers: { get: () => "text/html" }, body: new Response(`<p>${LONG.slice(0, 80)}</p>`).body });
  const res = await ingestAll([pageFeed("Partner")], sb, { parseFeed: async () => ({ items: items("p", 3) }), fetchImpl, now: NOW });
  assert.equal(res.fullCopy.failuresRecorded, 3);
  const [up] = failedLinkCalls(sb).filter((c) => c.op === "upsert");
  for (const row of up.rows) assert.deepEqual(Object.keys(row).sort(), ["failed_at", "reason", "source", "url"]);
  assert.deepEqual(up.rows.map((r) => r.reason), ["HTTP 404", "robots.txt does not allow it", "too short to be the full article, not stored"]);
  assert.deepEqual(up.opts, { onConflict: "url", ignoreDuplicates: false, count: "exact" });
  for (const blob of [up.rows, res.fullCopy, res.errors]) assert.equal(JSON.stringify(blob).includes("council"), false, "no article text");
  assert.equal(typeof res.fullCopy.skippedRecentFailures, "number");
});

test("the same link in two feeds is recorded once", async () => {
  const sb = fakeSupabase();
  const shared = items("x", 1);
  const parseFeed = async () => ({ items: shared.map((i) => ({ ...i, guid: `${i.guid}-${Math.random()}` })) });
  const run = pageFetcher({ reply: () => ({ ok: false, status: 500 }) });
  const res = await ingestAll([pageFeed("A"), pageFeed("B")], sb, { parseFeed, fetchImpl: run.fetchImpl, now: NOW });
  const [up] = failedLinkCalls(sb).filter((c) => c.op === "upsert");
  assert.equal(up.rows.length, 1);
  assert.equal(res.fullCopy.failuresRecorded, 1);
});

test("a failed read or write of failed_links is named in fullCopy.failed and printed as FAILED", async () => {
  const feeds = [pageFeed("Partner")];
  const opts = (fetchImpl) => ({ parseFeed: async () => ({ items: items("p", 2) }), fetchImpl, now: NOW });
  const failing = pageFetcher({ reply: () => ({ ok: false, status: 500 }) });

  const noRead = fakeSupabase({ fail: { "failed_links:select": true } });
  const a = await ingestAll(feeds, noRead, opts(failing.fetchImpl));
  assert.deepEqual(a.fullCopy.failed, ["failed-links read"]);
  assert.ok(a.errors.includes("supabase (failed_links read): boom"));
  const aLines = fullCopyLines(feeds, a.fullCopy, true);
  assert.match(aLines, /^Failed links: FAILED \(read\), see the errors below; 0 skipped/m);
  assert.match(aLines, /, 0 newly stored in story_bodies,/, "storing itself did not fail");

  const noWrite = fakeSupabase({ fail: { "failed_links:upsert": true } });
  const b = await ingestAll(feeds, noWrite, opts(failing.fetchImpl));
  assert.deepEqual(b.fullCopy.failed, ["failed-links write"]);
  assert.equal(b.fullCopy.failuresRecorded, 0);
  assert.match(fullCopyLines(feeds, b.fullCopy, true), /^Failed links: FAILED \(write\)/m);

  const noClean = fakeSupabase({ fail: { "failed_links:delete": true } });
  const c = await ingestAll(feeds, noClean, opts(failing.fetchImpl));
  assert.deepEqual(c.fullCopy.failed, ["failed-links clean-up"]);
  assert.equal(c.fullCopy.failuresRecorded, 2, "recording still works");

  const ok = fakeSupabase();
  const d = await ingestAll(feeds, ok, opts(failing.fetchImpl));
  assert.match(fullCopyLines(feeds, d.fullCopy, true), /^Failed links: 0 skipped \(failed in the last 24 h\), 2 newly recorded\.$/m);
});

test("a dry run, or a run with no page-method feed, never touches failed_links", async () => {
  const dry = await ingestAll([pageFeed("Partner")], null, { parseFeed: async () => ({ items: items("p", 2) }), fetchImpl: noFetch, now: NOW });
  assert.equal(dry.fullCopy.skippedRecentFailures, 0);
  assert.equal(dry.fullCopy.failuresRecorded, 0);

  // A feed-method teaser sends no request, so there is nothing to record.
  const sb = fakeSupabase();
  const short = { items: [{ title: "T", link: "https://n.example/t", guid: "t", isoDate: new Date(NOW).toISOString(), "content:encoded": "<p>Just a teaser.</p>" }] };
  const feed = { name: "Partner", url: "u", category: "top", fullCopy: { allowed: true, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => short, fetchImpl: noFetch, now: NOW });
  assert.equal(failedLinkCalls(sb).length, 0);
  assert.equal(res.fullCopy.failuresRecorded, 0);
});

test("failed_links is private: RLS on, no policy, no grants to the public keys", () => {
  const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
  assert.match(sql, /create table if not exists failed_links \(/);
  assert.match(sql, /^alter table failed_links enable row level security;$/m);
  assert.match(sql, /^revoke all on failed_links from anon, authenticated;$/m);
  assert.doesNotMatch(sql, /create policy[^;]* on failed_links/i);
  assert.doesNotMatch(sql, /grant [^;]* on failed_links/i);
  const table = sql.slice(sql.indexOf("create table if not exists failed_links"));
  assert.doesNotMatch(table.slice(0, table.indexOf(");")), /body|text_|html/i, "no column for page text");
});

test("a trailing 'The post ... appeared first on ...' sentence is cut from the snippet (PP-79)", () => {
  const t = "Plus: More Homegrown Tap & Dough locations and a new mountain food fest. The post Coming Soon: Snipeburger, Tillie's set February opening date appeared first on Denver Westword.";
  assert.equal(snippet(t), "Plus: More Homegrown Tap & Dough locations and a new mountain food fest.");
  assert.equal(snippet("A plain summary. The post office opened."), "A plain summary. The post office opened.");
});
