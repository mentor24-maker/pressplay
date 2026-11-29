import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ingestAll, resolveBodies, normalizeItem, GUID_BATCH, STORY_RETENTION_DAYS, STORY_ID_PAGE,
  FULL_COPY_BUDGET_MS, PAGE_TIME_NEEDED_MS, BODY_WRITE_BATCH, attentionScore, boostAttention, groupAndBoost,
} from "./ingest.js";
import { PAGE_ROWS } from "./events.js";
import { MAX_PAGES_PER_FEED, MAX_PAGE_ATTEMPTS_PER_FEED, siteOfLink } from "./fullCopy.js";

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
 * `kept` maps "games"/"predictions" to the story ids they point to; `removed`
 * is the count the stories delete reports; `pageCap` caps rows per page the
 * way a server's max-rows setting would.
 */
function fakeSupabase({ stored = [], fail = {}, kept = {}, removed = 0, pageCap = Infinity } = {}) {
  const calls = [];
  const from = (table) => {
    const q = { table, op: null, filters: [] };
    const run = () => {
      calls.push(q);
      if (fail[`${table}:${q.op}`]) return { error: { message: "boom" } };
      if (q.op === "delete") return { error: null, count: table === "stories" ? removed : 0 };
      if (table === "story_bodies") return { data: stored.filter((g) => q.vals.includes(g)).map((g) => ({ story_guid: g })), error: null };
      const [a, z] = q.range || [0, Infinity];
      return { data: (kept[table] || []).slice(a, Math.min(z + 1, a + pageCap)).map((id) => ({ story_id: id })), error: null };
    };
    const b = {
      upsert: async (rows, opts) => { calls.push({ table, op: "upsert", rows, opts }); return fail[`${table}:upsert`] ? { error: { message: "boom" } } : { error: null, count: rows.length }; },
      select: (cols) => { q.op = "select"; q.cols = cols; return b; },
      delete: (opts) => { q.op = "delete"; q.opts = opts; return b; },
      in: (col, vals) => { q.vals = vals; return b; },
      lt: (col, cutoff) => { q.col = col; q.cutoff = cutoff; return b; },
      not: (col, op, value) => { q.filters.push({ col, op, value }); return b; },
      order: () => b,
      range: (a, z) => { q.range = [a, z]; return b; },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };
    return b;
  };
  return { from, calls };
}

const noFetch = async () => { throw new Error("no page may be fetched"); };

test("with full copy off, stories are written as before and story_bodies only gets the clean-up", async () => {
  const sb = fakeSupabase();
  const feed = { name: "Wire", url: "u", category: "top", fullCopy: { allowed: false, method: "feed" } };
  const res = await ingestAll([feed], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.equal(res.written, 2);
  assert.deepEqual(res.errors, []);
  const ops = sb.calls.map((c) => `${c.table}:${c.op}`);
  assert.deepEqual(ops, ["story_bodies:delete", "games:select", "predictions:select", "stories:delete", "stories:upsert"], "clean-up runs first");
  assert.equal(sb.calls[0].cutoff, "2026-10-10T18:00:00.000Z");
  assert.deepEqual(res.fullCopy, { candidates: 0, stored: 0, deleted: 0, skippedForTime: 0, failed: [] });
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
  assert.deepEqual(res.fullCopy, { candidates: 2, stored: 0, deleted: 0, skippedForTime: 0, failed: [] });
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

test("stories older than STORY_RETENTION_DAYS are deleted, with the right cutoff, and the count comes back", async () => {
  assert.equal(STORY_RETENTION_DAYS, 14);
  const sb = fakeSupabase({ removed: 37 });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const [del] = storyDeletes(sb);
  assert.equal(del.col, "published_at");
  assert.equal(del.cutoff, "2026-10-26T18:00:00.000Z", "14 days before now");
  assert.deepEqual(del.opts, { count: "exact" });
  assert.deepEqual(del.filters, [], "nothing to keep, so no extra filter");
  assert.deepEqual(res.storyCleanUp, { removed: 37, failed: false });
  assert.deepEqual(res.errors, []);
});

test("a story a game or a prediction points to is never deleted", async () => {
  const sb = fakeSupabase({ kept: { games: [5, 9], predictions: [9, 12] }, removed: 3 });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const [del] = storyDeletes(sb);
  assert.deepEqual(del.filters, [{ col: "id", op: "in", value: "(5,9,12)" }]);
  for (const t of ["games", "predictions"]) {
    const read = sb.calls.find((c) => c.table === t);
    assert.equal(read.cols, "story_id");
    assert.deepEqual(read.filters, [{ col: "story_id", op: "is", value: null }]);
  }
  assert.equal(res.storyCleanUp.removed, 3);
});

test("the kept ids are read page by page until an empty page, even when the server caps a page", async () => {
  const games = Array.from({ length: STORY_ID_PAGE + 7 }, (_, i) => i + 1);
  const sb = fakeSupabase({ kept: { games }, pageCap: 400 });
  await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  const reads = sb.calls.filter((c) => c.table === "games");
  // Pages of 400, 400 and 207 rows, then an empty page ends it.
  assert.deepEqual(reads.map((c) => c.range[0]), [0, 400, 800, 1007]);
  const [del] = storyDeletes(sb);
  assert.equal(del.filters[0].value, `(${games.join(",")})`, "every game's story is kept");
});

test("a failed delete is reported as FAILED, never as 0 removed", async () => {
  const sb = fakeSupabase({ fail: { "stories:delete": true } });
  const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
  assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
  assert.ok(res.errors.includes("supabase (stories clean-up): boom"));
  assert.equal(res.written, 2, "the new stories are still saved");
});

test("if the games or predictions cannot be read, no story is deleted and the run says so", async () => {
  for (const table of ["games", "predictions"]) {
    const sb = fakeSupabase({ fail: { [`${table}:select`]: true } });
    const res = await ingestAll([wire], sb, { parseFeed: async () => parsedFeed(), fetchImpl: noFetch, now: NOW });
    assert.equal(storyDeletes(sb).length, 0, `nothing deleted when ${table} cannot be read`);
    assert.deepEqual(res.storyCleanUp, { removed: null, failed: true });
    assert.ok(res.errors.includes(`supabase (stories clean-up skipped, could not read ${table}): boom`));
    assert.equal(res.written, 2);
  }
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
