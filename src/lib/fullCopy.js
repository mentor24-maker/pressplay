/**
 * PressPlay Today — full copy, kept private.
 *
 * THE RULE (PP-3, decided by Dane on 2026-11-09; do not weaken casually):
 * - Full article text is stored ONLY for a feed whose entry in data/feeds.json
 *   says `"fullCopy": { "allowed": true, ... }`. Missing or anything else = off.
 *   A feed is turned on only by Dane's choice. Since PP-79 (2026-12-25) he has
 *   chosen to copy a few Denver outlets without asking them first, as sample
 *   data; they stay private and robots.txt is still honoured.
 * - STORED IS NOT SENT TO THE AI (Dane's choice A on PP-79, 2026-12-25): stored
 *   text goes to Claude only for a feed that also says `"sendToAI": true`
 *   inside its `fullCopy`. Missing = never. The Colorado Sun and
 *   Colorado Public Radio block both OpenAI's and Anthropic's crawlers in
 *   robots.txt (checked 2026-12-27), so they and KDVR are samples for us only;
 *   Claude sees their headlines and snippets.
 * - It goes in the private `story_bodies` table, which only the server's
 *   service-role key can read. Never the public `stories` table, never the
 *   site, never the public API, never game text shown to players.
 * - It is never printed in a log or an error message. Errors name the feed and
 *   the link, never the text.
 * - It is kept RETENTION_DAYS days, then deleted.
 * - We never get around a paywall, a login or a site's robots.txt: the "page"
 *   method reads only what an anonymous reader may, and only where robots.txt
 *   allows our reader.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanText } from "./text.js";

export const USER_AGENT = "PressPlayToday/0.1 (+https://pressplay.today; feed reader)";
export const ROBOTS_TOKEN = "pressplaytoday";
export const RETENTION_DAYS = 30;
export const METHODS = ["feed", "page"];
/** Pages STORED per outlet (site) per run, however many feeds it has. This alone does not keep a run inside the 60-second cron limit (see "Not safe to switch on yet" in docs/OVERVIEW.md). */
export const MAX_PAGES_PER_FEED = 15;
/**
 * Page requests per outlet (site) per run, stored or not. A link that fails (HTTP
 * error, too short) does not use up a stored slot, so links that keep failing
 * cannot block the stories behind them; this hard limit keeps the run short.
 * A robots.txt refusal sends no page request and does not count.
 */
export const MAX_PAGE_ATTEMPTS_PER_FEED = 25;
/** Shorter than this is a teaser or an empty page, not full copy. */
export const MIN_BODY_CHARS = 200;
/**
 * Hours a "page"-method link that failed (an error, a robots.txt refusal, or
 * teaser-length text) is left alone before it is tried again (PP-18). It is
 * kept in the private `failed_links` table: link, outlet, reason, time.
 */
export const FAILED_LINK_RETRY_HOURS = 24;

/** ISO time before which a failed link may be tried again. */
export function failedLinkCutoff(now = Date.now(), hours = FAILED_LINK_RETRY_HOURS) {
  return new Date(now - hours * 36e5).toISOString();
}

/**
 * What a feed's entry allows. Only an explicit `allowed: true` with a known
 * method turns full copy on; everything else is off.
 * Returns { allowed, method, problem } — `problem` explains a setting that is
 * on but unusable (it is then treated as off).
 */
export function fullCopyPolicy(feed) {
  const fc = feed && feed.fullCopy;
  if (!fc || fc.allowed !== true) return { allowed: false, method: null, problem: null };
  if (!METHODS.includes(fc.method)) {
    return { allowed: false, method: null, problem: `fullCopy.method must be one of ${METHODS.join(", ")}` };
  }
  return { allowed: true, method: fc.method, problem: null };
}

/**
 * Names of the outlets whose stored text may be sent to Claude: only an
 * explicit `fullCopy.sendToAI: true` on a feed that is also allowed. Everything
 * else is kept for us alone.
 */
export function aiAllowedSources(feeds) {
  return new Set((feeds || [])
    .filter((f) => fullCopyPolicy(f).allowed && f.fullCopy.sendToAI === true)
    .map((f) => f.name));
}

/** Reads data/feeds.json (from the project folder) and returns aiAllowedSources. */
export function loadAiAllowedSources() {
  const { feeds } = JSON.parse(readFileSync(path.join(process.cwd(), "data", "feeds.json"), "utf8"));
  return aiAllowedSources(feeds);
}

/** Inline tags (bold, links, ...) vanish without leaving a space: "<b>x</b>." stays "x.". */
const INLINE_TAGS = /<\/?(?:a|abbr|b|cite|em|i|mark|q|small|span|strong|sub|sup|time|u)\b[^>]*>/gi;
const paraText = (html) => cleanText(String(html).replace(INLINE_TAGS, ""));

/** HTML to plain text that keeps paragraph breaks. */
export function htmlToText(html = "") {
  const withoutJunk = String(html)
    .replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const paras = withoutJunk
    .split(/<\/p>|<br\s*\/?>|<\/h[1-6]>|<\/li>|<\/blockquote>/i)
    .map((chunk) => paraText(chunk))
    .filter(Boolean);
  return paras.join("\n\n");
}

/**
 * The full text a feed item itself carries (a full-text feed), or "".
 * Only `content:encoded`: rss-parser fills `content` from <description>,
 * which is the teaser, and a teaser must never be stored as full copy.
 */
export function bodyFromFeedItem(item) {
  return htmlToText((item && item["content:encoded"]) || "");
}

/**
 * The article's paragraphs from a page. Keeps only <p> text so menus,
 * footers and ads are dropped. When the page has <article> elements, looks
 * at every one and keeps the one whose paragraph text is longest (a page
 * often puts a short related-story card before the real story); a tie goes
 * to the earlier one. With no <article>, reads paragraphs from the whole page.
 */
export function extractArticleText(html = "") {
  const src = String(html).replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ");
  const articles = [...src.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map((m) => paragraphsOf(m[0]));
  if (articles.length === 0) return paragraphsOf(src).join("\n\n");
  const length = (paras) => paras.reduce((n, t) => n + t.length, 0);
  let best = articles[0];
  for (const paras of articles.slice(1)) if (length(paras) > length(best)) best = paras;
  return best.join("\n\n");
}

/** The non-empty <p> texts inside a piece of HTML. */
function paragraphsOf(scope) {
  return [...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => paraText(m[1]))
    .filter((t) => t.length > 0);
}

/**
 * Does robots.txt let our reader fetch `path`? Follows the usual rules: the
 * group naming our reader (the name before any "/", any case) wins over `*`; within it the longest matching rule
 * wins, Allow on a tie; `*` and `$` in rules are honoured; an empty
 * Disallow allows everything.
 */
export function robotsAllows(robotsTxt, path, token = ROBOTS_TOKEN) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(robotsTxt || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      // Only the name before any "/" counts, so "PressPlayToday/0.1" is us.
      current.agents.push(value.split("/")[0].trim().toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === "allow" || key === "disallow") current.rules.push({ allow: key === "allow", pattern: value });
    }
  }
  const ours = groups.filter((g) => g.agents.includes(token));
  const chosen = ours.length ? ours : groups.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules).filter((r) => r.pattern !== "");
  let best = null;
  for (const r of rules) {
    if (!robotsPatternMatches(r.pattern, path)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

function robotsPatternMatches(pattern, path) {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp("^" + re + (anchored ? "$" : "")).test(path);
}

/** Redirects followed per page, each one checked again before it is fetched. */
export const MAX_REDIRECTS = 3;

/** The most of one article page we read. A bigger reply is refused, not cut short. */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_PAGE_MB = MAX_PAGE_BYTES / (1024 * 1024);

/** "www.news.example" and "news.example" are the same outlet; anything else is not. */
const siteOf = (u) => u.hostname.toLowerCase().replace(/^www\./, "");

/** The outlet a link belongs to, by the same rule as siteOf; null if it is not a readable web address or has no host (mailto:, urn:, data:). */
export function siteOfLink(link) {
  try { return siteOf(new URL(link)) || null; } catch { return null; }
}

/**
 * Fetch one article page's text, honouring robots.txt.
 * Returns { text, error }. `error` never contains page text.
 * A robots.txt that is missing (404) allows; one that cannot be read any
 * other way refuses, so a doubt never becomes a fetch.
 * Redirects are followed by hand (at most MAX_REDIRECTS): every hop must stay
 * on the outlet's own site and pass robots.txt again, so a link that bounces
 * to a disallowed path, a login or another site is never fetched.
 * Only an HTML reply is read, and at most MAX_PAGE_BYTES of it; every reply
 * that is not read (a redirect, an HTTP error, another file type, one too
 * big) has its body cancelled.
 */
export async function fetchPageBody(url, { fetchImpl = fetch, robotsCache = new Map() } = {}) {
  let target;
  try { target = new URL(url); } catch { return { text: "", error: "not a valid link" }; }
  const site = siteOf(target);

  for (let hop = 0; ; hop++) {
    if (!/^https?:$/.test(target.protocol)) return { text: "", error: hop ? "redirected off the web, not fetched" : "not a web link" };
    if (siteOf(target) !== site) return { text: "", error: "redirected to another site, not fetched" };

    let allowed = robotsCache.get(target.origin);
    if (allowed === undefined) {
      allowed = await readRobots(target.origin, fetchImpl);
      robotsCache.set(target.origin, allowed);
    }
    if (typeof allowed === "string") return { text: "", error: allowed };
    if (!allowed(target.pathname + target.search)) {
      return { text: "", error: hop ? "redirected to a page robots.txt does not allow, not fetched" : "robots.txt does not allow it" };
    }

    let res;
    try {
      res = await fetchImpl(target.href, {
        headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      return { text: "", error: `could not fetch (${err.name || "error"})` };
    }

    if (res.status >= 300 && res.status < 400) {
      const location = headerOf(res, "location");
      await dropBody(res); // the redirect reply's own body is never read
      if (!location) return { text: "", error: `HTTP ${res.status} with no redirect target` };
      if (hop >= MAX_REDIRECTS) return { text: "", error: `more than ${MAX_REDIRECTS} redirects, not fetched` };
      try { target = new URL(location, target); } catch { return { text: "", error: "redirect to an invalid link" }; }
      continue;
    }
    if (!res.ok) { await dropBody(res); return { text: "", error: `HTTP ${res.status}` }; }

    const type = pageType(res);
    if (!HTML_TYPES.includes(type)) {
      await dropBody(res);
      return { text: "", error: `not a web page (${type || "no content-type"}), not read` };
    }
    const declared = Number(headerOf(res, "content-length"));
    if (Number.isFinite(declared) && declared > MAX_PAGE_BYTES) {
      await dropBody(res);
      return { text: "", error: `page larger than ${MAX_PAGE_MB} MB, not read` };
    }
    try {
      const html = await readCapped(res, MAX_PAGE_BYTES);
      if (html === null) return { text: "", error: `page larger than ${MAX_PAGE_MB} MB, not read` };
      return { text: extractArticleText(html), error: null };
    } catch (err) {
      return { text: "", error: `could not read the page (${err.name || "error"})` };
    }
  }
}

/** Only these content-types are read as article pages. */
const HTML_TYPES = ["text/html", "application/xhtml+xml"];

const headerOf = (res, name) =>
  res.headers && typeof res.headers.get === "function" ? res.headers.get(name) : null;

/** "Text/HTML; charset=utf-8" -> "text/html"; "" when there is none. */
const pageType = (res) => String(headerOf(res, "content-type") || "").split(";")[0].trim().toLowerCase();

/** Hang up on a reply we will not read, so it holds no connection open. Never throws. */
async function dropBody(res) {
  try { await res.body?.cancel(); } catch { /* already closed or locked: nothing left to free */ }
}

/**
 * Read a reply's body as UTF-8, at most `limit` bytes. Returns the text, or
 * null when the body passed the limit (reading stops there and the rest of
 * the download is cancelled).
 */
async function readCapped(res, limit) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const hangUp = async () => { try { await reader.cancel(); } catch { /* nothing left to free */ } };
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await hangUp(); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    await hangUp(); // a read that fails partway still frees the connection
    throw err;
  }
  return text + decoder.decode();
}

/** A function (path) => boolean, or a string saying why robots.txt could not be read. */
async function readRobots(origin, fetchImpl) {
  try {
    const res = await fetchImpl(`${origin}/robots.txt`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404 || res.status === 410) return () => true;
    if (!res.ok) return `robots.txt unreadable (HTTP ${res.status}), so not fetched`;
    const txt = await res.text();
    return (path) => robotsAllows(txt, path);
  } catch (err) {
    return `robots.txt unreadable (${err.name || "error"}), so not fetched`;
  }
}

/** The cut-off before which stored full copy is deleted. */
export function retentionCutoff(now = Date.now(), days = RETENTION_DAYS) {
  return new Date(now - days * 864e5).toISOString();
}
