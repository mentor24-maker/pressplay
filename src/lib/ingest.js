/**
 * PressPlay Today — RSS ingestion core.
 *
 * COPYRIGHT POSTURE (do not change casually; the rule since PP-3, 2026-11-09):
 * - PUBLISHED (the public `stories` table, the site, games shown to players):
 *   ONLY headline, short snippet, source attribution, timestamp, the facts,
 *   and the link back to the original article. Never full text, never images.
 * - STORED PRIVATELY: full article text, only from outlets switched on
 *   (since PP-79 Dane's choice; each feed's `fullCopy.allowed` in data/feeds.json, off by default), in
 *   the private `story_bodies` table, for 30 days. See src/lib/fullCopy.js.
 * Games are built from facts, always attributed and linked to the source.
 */
import Parser from "rss-parser";
import { cleanText } from "./text.js";
import {
  fullCopyPolicy, bodyFromFeedItem, fetchPageBody, retentionCutoff, failedLinkCutoff, siteOfLink,
  MAX_PAGES_PER_FEED, MAX_PAGE_ATTEMPTS_PER_FEED, MIN_BODY_CHARS, USER_AGENT,
} from "./fullCopy.js";
import { GUID_BATCH } from "./batches.js";
import { EVENT_WINDOW_HOURS, PAGE_ROWS, linkEvents } from "./events.js";

const parser = new Parser({
  timeout: 15000,
  headers: { "User-Agent": USER_AGENT },
});

export { cleanText };

const SNIPPET_MAX = 280;
const MAX_AGE_HOURS = 48;
/**
 * How far ahead of now a story's date may be and still count (PP-23): room
 * for two clocks that differ slightly. A story dated later than this would
 * otherwise score full freshness until its date caught up.
 */
export const FUTURE_ALLOWANCE_HOURS = 1;
/** True when `at` is more than FUTURE_ALLOWANCE_HOURS after `now`. */
const tooFarAhead = (at, now) => (at.getTime() - now) / 36e5 > FUTURE_ALLOWANCE_HOURS;
/** story_bodies lookups per request (defined in batches.js, shared with events.js). */
export { GUID_BATCH };
/**
 * Stories older than this are deleted every real run (PP-14). They stopped
 * being refreshed after MAX_AGE_HOURS, so they would sit forever with a frozen
 * score; and since a feed item older than MAX_AGE_HOURS is skipped, a removed
 * story never comes back.
 */
export const STORY_RETENTION_DAYS = 14;
/** Rows per request when reading which stories games, predictions and Today's Five point to. */
export const STORY_ID_PAGE = 1000;
/** Tables whose rows cascade from a story: a story any of them points to (by id) is never cleaned up. */
const STORY_KEEPERS = ["games", "predictions"];
/**
 * Tables that point to a story by guid and refuse its delete (PP-24): a story
 * any of them points to is never cleaned up. `order` pages them steadily.
 */
const STORY_GUID_KEEPERS = [{ table: "todays_five", order: ["day", "slot"] }];
/**
 * Old stories deleted per request, by id. Ids are short, so a batch this size
 * keeps each request address small however many stories are kept.
 */
export const STORY_DELETE_BATCH = 200;
/**
 * The whole full-copy step's time allowance, measured from the start of
 * ingestAll and shared by every feed (PP-16). The scheduled run is cut off at
 * 60 seconds (the route's maxDuration); this leaves room for event grouping,
 * which runs after it, and for a page started just before the deadline.
 */
export const FULL_COPY_BUDGET_MS = 40_000;
/**
 * Time a page request may need: fetchPageBody's own 10-second limit per
 * request. With less than this left before the deadline, no new page starts.
 */
export const PAGE_TIME_NEEDED_MS = 10_000;
/** story_bodies rows per write: fetched text is saved as it comes in, not only when a feed finishes. */
export const BODY_WRITE_BATCH = 5;

/** Truncate at a word boundary. */
export function snippet(text, max = SNIPPET_MAX) {
  // WordPress feeds end the excerpt with "The post <title> appeared first on <site>." (PP-79): drop it.
  const t = cleanText(text).replace(/\s*The post\b.*?\bappeared first on\b[^.]*\.?\s*$/is, "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

/**
 * Attention score (0–100): freshness plus how widely the story is covered (PP-19).
 * - Freshness, the base: 80 * exp(-ageHours / 12), so 80 when brand new,
 *   half of that after about 8.3 hours.
 * - Coverage: COVERAGE_POINTS for each outlet beyond the first in the story's
 *   event (outlets = different `source` values among the event's stories),
 *   at most COVERAGE_MAX. One outlet adds nothing.
 * Freshness tops out at 80, not 100, so a fresh story three outlets carry
 * never ties a fresh story one outlet ran at a capped 100.
 * A new story is in no event yet, so ingestion scores it with one outlet;
 * boostAttention adds the coverage once events are grouped.
 * Future dates: up to FUTURE_ALLOWANCE_HOURS ahead counts as brand new;
 * later than that, normalizeItem skips the story and boostAttention scores it 0.
 * Later ideas: share velocity, search trends, click-through.
 */
export const FRESHNESS_MAX = 80;
export const COVERAGE_POINTS = 5;
export const COVERAGE_MAX = 20;

export function attentionScore(publishedAt, now = Date.now(), outlets = 1) {
  const ageH = Math.max(0, (now - publishedAt.getTime()) / 36e5);
  const freshness = FRESHNESS_MAX * Math.exp(-ageH / 12);
  const extra = Math.max(0, Math.floor(Number(outlets) || 1) - 1);
  const coverage = Math.min(COVERAGE_MAX, COVERAGE_POINTS * extra);
  return Math.min(100, Math.max(0, Math.round(freshness + coverage)));
}

/** Normalize one rss-parser item into a story row. Returns null to skip. */
export function normalizeItem(item, feed, now = Date.now()) {
  const url = (item.link || "").trim();
  const title = cleanText(item.title || "");
  if (!url || !title) return null;

  const publishedAt = item.isoDate ? new Date(item.isoDate) : item.pubDate ? new Date(item.pubDate) : new Date(now);
  if (Number.isNaN(publishedAt.getTime())) return null;
  if ((now - publishedAt.getTime()) / 36e5 > MAX_AGE_HOURS) return null; // stale
  if (tooFarAhead(publishedAt, now)) return null; // dated in the future: a later run stores it once its date is near

  return {
    guid: item.guid || url, // stable identity for upsert
    title,
    url,
    source: feed.name,
    category: feed.category,
    snippet: snippet(item.contentSnippet || item.content || item.summary || ""),
    published_at: publishedAt.toISOString(),
    attention: attentionScore(publishedAt, now),
  };
}

/**
 * Normalize a parsed feed. Returns the public story rows, plus — only when
 * the feed allows full copy — one candidate per story for the private store.
 */
export function storiesFromParsed(parsed, feed, now = Date.now()) {
  const policy = fullCopyPolicy(feed);
  const stories = [];
  const candidates = [];
  for (const item of parsed.items || []) {
    const story = normalizeItem(item, feed, now);
    if (!story) continue;
    stories.push(story);
    if (policy.allowed) {
      candidates.push({
        story_guid: story.guid,
        url: story.url,
        source: feed.name,
        method: policy.method,
        text: policy.method === "feed" ? bodyFromFeedItem(item) : null,
      });
    }
  }
  const problem = policy.problem ? `${policy.problem}; full copy treated as off` : null;
  return { stories, candidates, problem };
}

/** Fetch and normalize a single feed. Never throws; returns {stories, candidates, error}. */
export async function ingestFeed(feed, { parseFeed = (url) => parser.parseURL(url), now = Date.now() } = {}) {
  try {
    const parsed = await parseFeed(feed.url);
    const { stories, candidates, problem } = storiesFromParsed(parsed, feed, now);
    return { feed: feed.name, stories, candidates, error: problem };
  } catch (err) {
    return { feed: feed.name, stories: [], candidates: [], error: err.message };
  }
}

/** Parse an XML string (used by offline tests). */
export async function ingestXml(xml, feed, now = Date.now()) {
  const parsed = await parser.parseString(xml);
  return storiesFromParsed(parsed, feed, now).stories;
}

/**
 * The key full copy is grouped and capped by: the outlet's site (host name,
 * lower-cased, leading "www." removed), so two feeds from one outlet share
 * one budget. A link that is not a readable web address keeps its feed name.
 */
const outletOf = (c) => siteOfLink(c.url) ?? `feed:${c.source}`;

/**
 * Turn candidates into private `story_bodies` rows: skip stories already
 * stored and guids seen twice, read the text a full-text feed carries, fetch
 * pages (robots.txt honoured). Per outlet (site, see outletOf) per run, at
 * most MAX_PAGES_PER_FEED pages are stored and at most
 * MAX_PAGE_ATTEMPTS_PER_FEED page requests are sent, however many feeds that
 * outlet has, so links that keep failing cannot block the stories behind
 * them. Errors name the feed and the link, never the text.
 * No page request starts once less than PAGE_TIME_NEEDED_MS is left before
 * `deadline` (read from `clock`); each such page is counted in
 * `skippedForTime` and waits for the next run. When `onBatch` is given, it is
 * awaited with every BODY_WRITE_BATCH new rows, and once more with whatever
 * is left at the end, so rows are saved while the outlet is still going.
 * A "page" link in `recentFailures` (it failed within FAILED_LINK_RETRY_HOURS)
 * is skipped before any request, robots.txt included, and does not use up the
 * outlet's page budget; each is counted in `skippedRecentFailures`. Page links
 * that fail this run (an error, a robots.txt refusal, or teaser length) come
 * back in `failures` as {url, source, reason} to be recorded: never any text.
 */
export async function resolveBodies(candidates, {
  already = new Set(), fetchImpl = fetch, now = Date.now(), robotsCache = new Map(),
  deadline = Infinity, clock = Date.now, onBatch = null, recentFailures = new Set(),
} = {}) {
  const rows = [];
  const errors = [];
  const failures = [];
  let skippedForTime = 0;
  let skippedRecentFailures = 0;
  let pending = [];
  const flush = async () => {
    if (!onBatch || !pending.length) return;
    const batch = pending;
    pending = [];
    await onBatch(batch);
  };
  const seen = new Set(already);
  const storedBySite = new Map();
  const requestsBySite = new Map();
  const fetchedAt = new Date(now).toISOString();
  for (const c of candidates) {
    if (seen.has(c.story_guid)) continue;
    seen.add(c.story_guid);
    let text = c.text;
    const site = outletOf(c);
    if (c.method === "page") {
      if (recentFailures.has(c.url)) { skippedRecentFailures++; continue; } // failed lately: left alone until the wait is over
      const requests = requestsBySite.get(site) || 0;
      if ((storedBySite.get(site) || 0) >= MAX_PAGES_PER_FEED || requests >= MAX_PAGE_ATTEMPTS_PER_FEED) continue; // the rest wait for the next run
      if (deadline - clock() < PAGE_TIME_NEEDED_MS) { skippedForTime++; continue; } // out of time: the next run fetches it
      // Count page requests (each redirect hop is one); robots.txt reads are cached per site and not counted.
      let sent = 0;
      const counting = (url, opts) => { if (!String(url).endsWith("/robots.txt")) sent++; return fetchImpl(url, opts); };
      const got = await fetchPageBody(c.url, { fetchImpl: counting, robotsCache });
      requestsBySite.set(site, requests + sent);
      if (got.error) {
        errors.push(`${c.source}: full copy for ${c.url}: ${got.error}`);
        failures.push({ url: c.url, source: c.source, reason: got.error });
        continue;
      }
      text = got.text;
    }
    if (!text || text.length < MIN_BODY_CHARS) {
      const reason = "too short to be the full article, not stored";
      errors.push(`${c.source}: full copy for ${c.url}: ${reason}`);
      // A feed-method teaser sent no request, so there is nothing to save by skipping it.
      if (c.method === "page") failures.push({ url: c.url, source: c.source, reason });
      continue;
    }
    // Only downloaded pages count against the outlet's cap: text a full-text
    // feed carries costs the site nothing, and must not crowd out a page feed.
    if (c.method === "page") storedBySite.set(site, (storedBySite.get(site) || 0) + 1);
    const row = { story_guid: c.story_guid, body: text, method: c.method, source: c.source, fetched_at: fetchedAt };
    rows.push(row);
    pending.push(row);
    if (pending.length >= BODY_WRITE_BATCH) await flush();
  }
  await flush();
  return { rows, errors, skippedForTime, skippedRecentFailures, failures };
}

/**
 * The "page" links among `urls` that failed after `cutoff`, read in batches
 * of GUID_BATCH (links are long and `.in()` puts them all in the URL).
 * Returns {links: Set} or {error}.
 */
async function recentFailedLinks(supabase, urls, cutoff) {
  const links = new Set();
  for (let i = 0; i < urls.length; i += GUID_BATCH) {
    const { data, error } = await supabase.from("failed_links").select("url")
      .in("url", urls.slice(i, i + GUID_BATCH)).gte("failed_at", cutoff);
    if (error) return { error };
    for (const d of data || []) links.add(d.url);
  }
  return { links };
}

/**
 * Every story_id one table points to, read a page at a time. It stops only on
 * an empty page: the server may cap a page below STORY_ID_PAGE, and stopping
 * on a short page could then miss ids (and delete a story with a game).
 */
async function storyIdsIn(supabase, table) {
  const ids = [];
  for (let start = 0; ;) {
    const { data, error } = await supabase.from(table).select("story_id")
      .not("story_id", "is", null).order("id").range(start, start + STORY_ID_PAGE - 1);
    if (error) return { error };
    if (!data || !data.length) return { ids };
    for (const d of data) ids.push(d.story_id);
    start += data.length; // the next page starts right after the rows actually returned
  }
}

/**
 * Every story_guid one table points to, paged the same way as storyIdsIn
 * (stopping only on an empty page), ordered by `order` so pages never shift.
 */
async function storyGuidsIn(supabase, table, order) {
  const guids = [];
  for (let start = 0; ;) {
    let q = supabase.from(table).select("story_guid");
    for (const col of order) q = q.order(col);
    const { data, error } = await q.range(start, start + STORY_ID_PAGE - 1);
    if (error) return { error };
    if (!data || !data.length) return { guids };
    for (const d of data) guids.push(d.story_guid);
    start += data.length;
  }
}

/**
 * Every story published before `cutoff`, as {id, guid}, read a page at a time
 * in id order and stopping only on an empty page (like storyIdsIn). Nothing
 * is deleted while this reads, so the pages never shift.
 */
async function storiesBefore(supabase, cutoff) {
  const rows = [];
  for (let start = 0; ;) {
    const { data, error } = await supabase.from("stories").select("id,guid")
      .lt("published_at", cutoff).is("hidden_at", null).order("id").range(start, start + STORY_ID_PAGE - 1);
    if (error) return { error };
    if (!data || !data.length) return { rows };
    rows.push(...data);
    start += data.length;
  }
}

/**
 * Delete stories published more than STORY_RETENTION_DAYS ago, keeping every
 * story a game or a prediction points to (those cascade, so deleting the
 * story would delete the game, its plays and the prediction picks) and every
 * story picked for Today's Five (that table refuses the delete, which would
 * fail the whole clean-up). Their private story_bodies and story_events rows
 * go with them by cascade.
 *
 * The keepers only ever grow (five picks a day, kept for good), so they are
 * never sent to the database as one list: a request address that long is
 * refused before it reaches the database. Instead the old stories are read,
 * the keepers are dropped here, and the rest are deleted by id,
 * STORY_DELETE_BATCH at a time.
 * Returns {removed} or {error}; if the keepers or the old stories cannot be
 * read, nothing is deleted.
 */
async function removeOldStories(supabase, now) {
  const cutoff = retentionCutoff(now, STORY_RETENTION_DAYS);
  const keep = new Set();
  for (const table of STORY_KEEPERS) {
    const r = await storyIdsIn(supabase, table);
    if (r.error) return { error: `supabase (stories clean-up skipped, could not read ${table}): ${r.error.message}` };
    for (const id of r.ids) keep.add(id);
  }
  const keepGuids = new Set();
  for (const { table, order } of STORY_GUID_KEEPERS) {
    const r = await storyGuidsIn(supabase, table, order);
    if (r.error) return { error: `supabase (stories clean-up skipped, could not read ${table}): ${r.error.message}` };
    for (const g of r.guids) keepGuids.add(g);
  }
  const old = await storiesBefore(supabase, cutoff);
  if (old.error) return { error: `supabase (stories clean-up skipped, could not read the old stories): ${old.error.message}` };
  const doomed = old.rows.filter((s) => !keep.has(s.id) && !keepGuids.has(s.guid)).map((s) => s.id);
  let removed = 0;
  for (let i = 0; i < doomed.length; i += STORY_DELETE_BATCH) {
    // The date filter stays on each delete too, so only an old story can ever go.
    const { error, count } = await supabase.from("stories").delete({ count: "exact" })
      .in("id", doomed.slice(i, i + STORY_DELETE_BATCH)).lt("published_at", cutoff).is("hidden_at", null);
    if (error) {
      const sofar = removed ? ` (${removed} removed before it stopped)` : "";
      return { error: `supabase (stories clean-up): ${error.message}${sofar}` };
    }
    removed += count ?? 0;
  }
  return { removed };
}

/** The first row for each guid: two feeds carrying one story would make the whole upsert fail. */
function uniqueByGuid(rows) {
  const seen = new Set();
  return rows.filter((r) => (seen.has(r.guid) ? false : (seen.add(r.guid), true)));
}

/**
 * Ingest all feeds and upsert into Supabase.
 * Pass supabase=null for a dry run (returns rows without writing; no article
 * page is fetched on a dry run).
 * Full copy goes only to the private `story_bodies` table, and only for feeds
 * that allow it; rows older than RETENTION_DAYS are deleted every run.
 * Stories older than STORY_RETENTION_DAYS are deleted every run too (except
 * those a game, a prediction or a Today's Five pick points to); `storyCleanUp` says how many, or
 * `failed: true` (with `removed: null`) when that step did not work.
 * Full copy has one deadline for the whole run, FULL_COPY_BUDGET_MS after the
 * start (read from `clock`); `fullCopy.skippedForTime` counts the pages it
 * left for the next run.
 * When any "page" link is a candidate, links that failed within
 * FAILED_LINK_RETRY_HOURS (the private `failed_links` table) are skipped
 * (`fullCopy.skippedRecentFailures`), this run's page failures are recorded
 * (`fullCopy.failuresRecorded`), and rows older than the wait are deleted.
 * A run with no page link never touches that table.
 */
export async function ingestAll(feeds, supabase = null, { parseFeed, fetchImpl = fetch, now = Date.now(), clock = Date.now } = {}) {
  const deadline = clock() + FULL_COPY_BUDGET_MS;
  const results = await Promise.all(feeds.map((f) => ingestFeed(f, { parseFeed, now })));
  const rows = uniqueByGuid(results.flatMap((r) => r.stories));
  const candidates = results.flatMap((r) => r.candidates);
  const errors = results.filter((r) => r.error).map((r) => `${r.feed}: ${r.error}`);

  let written = 0;
  // `failed` names each story_bodies step that did not work this run, so the
  // report says so instead of printing a count of zero as if all was well.
  const fullCopy = {
    candidates: candidates.length, stored: 0, deleted: 0, skippedForTime: 0,
    skippedRecentFailures: 0, failuresRecorded: 0, failed: [],
  };
  const storyCleanUp = { removed: 0, failed: false };
  if (!supabase) return { fetched: rows.length, written, errors, rows, fullCopy, storyCleanUp };

  // Retention first, every run, even with every feed off: page fetches below
  // can be slow, and a run cut short by the time limit must still clear old
  // copy (and copy a feed left behind before it was turned off).
  const del = await supabase.from("story_bodies").delete({ count: "exact" }).lt("fetched_at", retentionCutoff(now));
  if (del.error) { errors.push(`supabase (story_bodies clean-up): ${del.error.message}`); fullCopy.failed.push("clean-up"); }
  else fullCopy.deleted = del.count ?? 0;

  // Old stories next, for the same reason: before the slow steps below.
  const old = await removeOldStories(supabase, now);
  if (old.error) { errors.push(old.error); storyCleanUp.failed = true; storyCleanUp.removed = null; }
  else storyCleanUp.removed = old.removed;

  let storiesSaved = true;
  if (rows.length) {
    // Upsert on guid: re-running never duplicates; attention refreshes each run.
    const { error, count } = await supabase
      .from("stories")
      .upsert(rows, { onConflict: "guid", ignoreDuplicates: false, count: "exact" });
    if (error) { errors.push(`supabase: ${error.message}`); storiesSaved = false; }
    else written = count ?? rows.length;
  }

  // Full copy only once its stories are saved (story_bodies points at stories.guid).
  if (candidates.length && !storiesSaved) fullCopy.failed.push("skipped (stories not saved)");
  if (candidates.length && storiesSaved) {
    const already = new Set();
    let readOk = true;
    const guids = [...new Set(candidates.map((c) => c.story_guid))];
    for (let i = 0; i < guids.length; i += GUID_BATCH) {
      const { data, error } = await supabase.from("story_bodies").select("story_guid").in("story_guid", guids.slice(i, i + GUID_BATCH));
      if (error) { errors.push(`supabase (story_bodies read): ${error.message}`); readOk = false; break; }
      for (const d of data || []) already.add(d.story_guid);
    }
    if (!readOk) fullCopy.failed.push("read");
    else {
      // Links that failed lately are skipped; if they cannot be read, the run
      // goes on without skipping (the behaviour before PP-18) and says so.
      const pageUrls = [...new Set(candidates.filter((c) => c.method === "page").map((c) => c.url))];
      let recentFailures = new Set();
      if (pageUrls.length) {
        const cutoff = failedLinkCutoff(now);
        const old = await supabase.from("failed_links").delete({ count: "exact" }).lt("failed_at", cutoff);
        if (old.error) { errors.push(`supabase (failed_links clean-up): ${old.error.message}`); fullCopy.failed.push("failed-links clean-up"); }
        const recent = await recentFailedLinks(supabase, pageUrls, cutoff);
        if (recent.error) { errors.push(`supabase (failed_links read): ${recent.error.message}`); fullCopy.failed.push("failed-links read"); }
        else recentFailures = recent.links;
      }
      const newFailures = new Map();
      // Candidates are grouped by outlet (the link's site, see outletOf), not
      // by feed: two feeds from one outlet share one cap and fetch one page
      // at a time against that site. Different outlets fetch side by side,
      // all against the one deadline, and rows are written in small batches
      // as they come in: a run cut short by the time limit keeps what it
      // already fetched instead of losing it all.
      const bySite = new Map();
      for (const c of candidates) { const k = outletOf(c); bySite.set(k, [...(bySite.get(k) || []), c]); }
      const robotsCache = new Map();
      let writeFailed = false;
      await Promise.all([...bySite.values()].map(async (group) => {
        const feedNames = [...new Set(group.map((c) => c.source))].join(", ");
        const onBatch = async (batch) => {
          const up = await supabase
            .from("story_bodies")
            .upsert(batch, { onConflict: "story_guid", ignoreDuplicates: true, count: "exact" });
          if (up.error) { errors.push(`supabase (story_bodies write, ${feedNames}): ${up.error.message}`); writeFailed = true; }
          else fullCopy.stored += up.count ?? batch.length;
        };
        const resolved = await resolveBodies(group, { already, fetchImpl, now, robotsCache, deadline, clock, onBatch, recentFailures });
        errors.push(...resolved.errors);
        fullCopy.skippedForTime += resolved.skippedForTime;
        fullCopy.skippedRecentFailures += resolved.skippedRecentFailures;
        for (const f of resolved.failures) newFailures.set(f.url, f); // one row per link: a repeated key would fail the whole upsert
      }));
      if (writeFailed) fullCopy.failed.push("write");
      if (newFailures.size) {
        const failedAt = new Date(now).toISOString();
        const failedRows = [...newFailures.values()].map((f) => ({ url: f.url, source: f.source, reason: f.reason, failed_at: failedAt }));
        const up = await supabase.from("failed_links").upsert(failedRows, { onConflict: "url", ignoreDuplicates: false, count: "exact" });
        if (up.error) { errors.push(`supabase (failed_links write): ${up.error.message}`); fullCopy.failed.push("failed-links write"); }
        else fullCopy.failuresRecorded = up.count ?? failedRows.length;
      }
    }
  }

  return { fetched: rows.length, written, errors, rows, fullCopy, storyCleanUp };
}

/**
 * The coverage step of ingestion (PP-19): run after linkEvents, since a
 * story's event is only known once grouping has placed it. Reads the stories
 * of the last EVENT_WINDOW_HOURS and their story_events links, counts the
 * different outlets (`source`) per event, works out each story's score with
 * attentionScore, and writes back only the stories whose score changed.
 * A story with no event counts as one outlet.
 * A story dated more than FUTURE_ALLOWANCE_HOURS ahead (stored before PP-23)
 * scores 0 and is left out of its event's outlet count, until its date is
 * within the allowance.
 * Writes go one score at a time, GUID_BATCH stories per request (scores run
 * 0–100, so there are few distinct values): an update, never an upsert, so
 * nothing but `attention` is ever touched.
 * Never throws. Returns { considered, updated, errors, failed }: `failed`
 * names the step that did not work, so the report never shows a 0 as if all
 * was well.
 */
export async function boostAttention(supabase, { now = Date.now() } = {}) {
  const res = { considered: 0, updated: 0, errors: [], failed: null };
  const fail = (step, error) => { res.errors.push(`supabase (attention ${step}): ${error.message}`); res.failed = step; return res; };
  const since = new Date(now - EVENT_WINDOW_HOURS * 36e5).toISOString();

  try {
    const stories = [];
    for (let from = 0; ; from += PAGE_ROWS) {
      const { data, error } = await supabase
        .from("stories").select("guid,source,published_at,attention")
        .gte("published_at", since).order("published_at", { ascending: true }).order("guid", { ascending: true })
        .range(from, from + PAGE_ROWS - 1);
      if (error) return fail("read stories", error);
      stories.push(...(data || []));
      if (!data || data.length < PAGE_ROWS) break;
    }
    res.considered = stories.length;
    if (!stories.length) return res;

    const eventOf = new Map();
    const guids = stories.map((s) => s.guid);
    for (let i = 0; i < guids.length; i += GUID_BATCH) {
      const { data, error } = await supabase.from("story_events").select("story_guid,event_key").in("story_guid", guids.slice(i, i + GUID_BATCH));
      if (error) return fail("read links", error);
      for (const d of data || []) eventOf.set(d.story_guid, d.event_key);
    }

    const ahead = (s) => tooFarAhead(new Date(s.published_at), now);
    const outletsOf = new Map(); // event key -> Set of sources
    for (const s of stories) {
      const key = eventOf.get(s.guid);
      if (key == null || ahead(s)) continue;
      if (!outletsOf.has(key)) outletsOf.set(key, new Set());
      outletsOf.get(key).add(s.source);
    }

    const byScore = new Map(); // new score -> guids that need it
    for (const s of stories) {
      const at = new Date(s.published_at);
      if (Number.isNaN(at.getTime())) continue;
      const key = eventOf.get(s.guid);
      const score = ahead(s) ? 0 : attentionScore(at, now, key == null ? 1 : outletsOf.get(key)?.size ?? 1);
      if (score === s.attention) continue;
      if (!byScore.has(score)) byScore.set(score, []);
      byScore.get(score).push(s.guid);
    }

    for (const [score, list] of byScore) {
      for (let i = 0; i < list.length; i += GUID_BATCH) {
        const batch = list.slice(i, i + GUID_BATCH);
        const { error, count } = await supabase.from("stories")
          .update({ attention: score }, { count: "exact" }).in("guid", batch);
        if (error) return fail("write scores", error);
        res.updated += count ?? batch.length;
      }
    }
    return res;
  } catch (err) {
    return fail("step", err);
  }
}

/**
 * The two steps after the stories are saved, in order: group stories into
 * events (linkEvents), then raise the scores of stories several outlets
 * carry (boostAttention). The boost needs the events, so when grouping
 * failed it does not run, and `attention.failed` says it was skipped.
 * Used by both scripts/ingest.mjs and the cron route. Never throws.
 */
export async function groupAndBoost(supabase, { now = Date.now(), link = linkEvents, boost = boostAttention } = {}) {
  const events = await link(supabase, { now });
  if (events.failed) {
    return { events, attention: { considered: 0, updated: 0, errors: [], failed: "skipped (event grouping failed)" } };
  }
  return { events, attention: await boost(supabase, { now }) };
}
