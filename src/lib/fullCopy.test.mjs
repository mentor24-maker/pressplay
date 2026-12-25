import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fullCopyPolicy, htmlToText, bodyFromFeedItem, extractArticleText,
  robotsAllows, fetchPageBody, aiAllowedSources, retentionCutoff, RETENTION_DAYS, MAX_REDIRECTS, MAX_PAGE_BYTES,
} from "./fullCopy.js";

test("full copy is off unless a feed says allowed: true with a known method", () => {
  assert.equal(fullCopyPolicy({ name: "x" }).allowed, false);
  assert.equal(fullCopyPolicy({ fullCopy: { allowed: false, method: "page" } }).allowed, false);
  assert.equal(fullCopyPolicy({ fullCopy: { allowed: "true", method: "page" } }).allowed, false);
  const bad = fullCopyPolicy({ fullCopy: { allowed: true, method: "scrape" } });
  assert.equal(bad.allowed, false);
  assert.match(bad.problem, /method/);
  assert.deepEqual(fullCopyPolicy({ fullCopy: { allowed: true, method: "feed" } }), { allowed: true, method: "feed", problem: null });
});

test("only the outlets Dane chose (PP-79) have full copy on", async () => {
  const { readFile } = await import("node:fs/promises");
  const { feeds } = JSON.parse(await readFile(new URL("../../data/feeds.json", import.meta.url), "utf8"));
  assert.ok(feeds.length > 0);
  const chosen = ["Colorado Sun", "Colorado Public Radio", "KDVR FOX31 Denver"];
  const on = feeds.filter((f) => fullCopyPolicy(f).allowed).map((f) => f.name).sort();
  assert.deepEqual(on, [...chosen].sort());
  for (const f of feeds) assert.equal(fullCopyPolicy(f).problem, null, `${f.name} full copy setting is valid`);
});

test("no outlet's stored text goes to OpenAI unless it says sendToAI (PP-79)", async () => {
  const { readFile } = await import("node:fs/promises");
  const { feeds } = JSON.parse(await readFile(new URL("../../data/feeds.json", import.meta.url), "utf8"));
  assert.equal(aiAllowedSources(feeds).size, 0, "the three Denver outlets block OpenAI's crawler");
  const f = { name: "X", fullCopy: { allowed: true, method: "feed", sendToAI: true } };
  assert.deepEqual([...aiAllowedSources([f])], ["X"]);
  assert.equal(aiAllowedSources([{ name: "Y", fullCopy: { allowed: true, method: "feed" } }]).size, 0);
  assert.equal(aiAllowedSources([{ name: "Z", fullCopy: { allowed: false, method: "feed", sendToAI: true } }]).size, 0);
});

test("feed text keeps paragraphs and drops scripts", () => {
  const html = "<p>First &amp; one.</p><script>evil()</script><p>Second<br>line</p>";
  assert.equal(htmlToText(html), "First & one.\n\nSecond\n\nline");
  assert.equal(bodyFromFeedItem({ "content:encoded": "<p>A</p><p>B</p>" }), "A\n\nB");
  assert.equal(bodyFromFeedItem({}), "");
  assert.equal(bodyFromFeedItem({ content: "<p>Teaser from description</p>" }), "", "content is the teaser, never full copy");
});

test("page text comes from <article> paragraphs only", () => {
  const html = `<html><nav><p>Menu</p></nav><article><h1>T</h1><p>One.</p><style>p{}</style><p class="x">Two <b>bold</b>.</p></article><footer><p>Footer</p></footer></html>`;
  assert.equal(extractArticleText(html), "One.\n\nTwo bold.");
  assert.equal(extractArticleText("<p>No article</p><p>here</p>"), "No article\n\nhere");
});

test("page text comes from the <article> with the most paragraph text, not the first", () => {
  const card = `<article class="related"><p>Related: a short card.</p></article>`;
  const story = `<article><h1>Real</h1><p>The real story's first paragraph is long.</p><p>And a second paragraph.</p></article>`;
  const text = extractArticleText(`<html><main>${card}${story}</main>${card}</html>`);
  assert.equal(text, "The real story's first paragraph is long.\n\nAnd a second paragraph.");
  assert.ok(!text.includes("Related"));
  // A tie goes to the earlier <article>.
  assert.equal(extractArticleText("<article><p>First.</p></article><article><p>Later.</p></article>"), "First.");
});

test("robots.txt: our group beats *, longest rule wins, Allow on a tie", () => {
  const robots = `
User-agent: *
Disallow: /

User-agent: PressPlayToday
Disallow: /private/
Allow: /private/ok$
`;
  assert.equal(robotsAllows(robots, "/news/story"), true);
  assert.equal(robotsAllows(robots, "/private/x"), false);
  assert.equal(robotsAllows(robots, "/private/ok"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /", "/a"), false);
  assert.equal(robotsAllows("User-agent: *\nDisallow:", "/a"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf?x"), true);
  assert.equal(robotsAllows("", "/a"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /a\nAllow: /a", "/a"), true);
});

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const r = routes[url];
    if (r === undefined) return { ok: false, status: 404, text: async () => "" };
    if (r instanceof Error) throw r;
    // Like a real server: a page says it is HTML and its body is a stream.
    const sent = { location: r.location ?? null, "content-type": r.type ?? "text/html; charset=utf-8" };
    const headers = { get: (h) => sent[h.toLowerCase()] ?? null };
    return {
      ok: (r.status ?? 200) < 300, status: r.status ?? 200, headers,
      body: new Response(r.body ?? "").body, text: async () => r.body ?? "",
    };
  };
  return { impl, calls };
}

test("robots.txt: our name with a version or in any case still picks our group", () => {
  const robots = "User-agent: *\nAllow: /\n\nUser-agent: PressPlayToday/0.1\nDisallow: /private/\n";
  assert.equal(robotsAllows(robots, "/private/x"), false);
  assert.equal(robotsAllows(robots, "/news/story"), true);
  for (const name of ["pressplaytoday/2.0", "PRESSPLAYTODAY", "PressPlayToday"]) {
    assert.equal(robotsAllows(`User-agent: *\nAllow: /\n\nUser-agent: ${name}\nDisallow: /private/\n`, "/private/x"), false, name);
  }
  const other = "User-agent: *\nDisallow: /members/\n\nUser-agent: OtherBot/1.0\nDisallow: /private/\n";
  assert.equal(robotsAllows(other, "/private/x"), true, "another reader's group is not ours");
  assert.equal(robotsAllows(other, "/members/x"), false, "the * rules apply");
  assert.equal(robotsAllows("User-agent: *\nAllow: /\n\nUser-agent: pressplay\nDisallow: /\n", "/a"), true, "a partial name is not us");
});

test("a page robots.txt disallows is never fetched", async () => {
  const { impl, calls } = fakeFetch({
    "https://news.example/robots.txt": { body: "User-agent: *\nDisallow: /" },
    "https://news.example/story": { body: "<article><p>secret</p></article>" },
  });
  const got = await fetchPageBody("https://news.example/story", { fetchImpl: impl });
  assert.equal(got.text, "");
  assert.match(got.error, /robots/);
  assert.deepEqual(calls, ["https://news.example/robots.txt"]);
});

test("an unreadable robots.txt refuses; a missing one allows", async () => {
  const down = fakeFetch({ "https://a.example/robots.txt": { status: 503 } });
  const refused = await fetchPageBody("https://a.example/s", { fetchImpl: down.impl });
  assert.match(refused.error, /robots\.txt unreadable/);
  assert.equal(down.calls.length, 1);

  const missing = fakeFetch({ "https://b.example/s": { body: "<article><p>Text here.</p></article>" } });
  const ok = await fetchPageBody("https://b.example/s", { fetchImpl: missing.impl });
  assert.equal(ok.error, null);
  assert.equal(ok.text, "Text here.");
});

test("a page error never carries the page's text", async () => {
  const { impl } = fakeFetch({ "https://c.example/s": { status: 403, body: "<p>PAYWALLED TEXT</p>" } });
  const got = await fetchPageBody("https://c.example/s", { fetchImpl: impl });
  assert.equal(got.error, "HTTP 403");
  assert.doesNotMatch(got.error, /PAYWALLED/);
  assert.match((await fetchPageBody("ftp://x/y", { fetchImpl: impl })).error, /web link/);
});

test("retention is 30 days", () => {
  assert.equal(RETENTION_DAYS, 30);
  const now = Date.parse("2026-11-09T12:00:00Z");
  assert.equal(retentionCutoff(now), "2026-10-10T12:00:00.000Z");
});

test("a redirect to a path robots.txt disallows is never fetched", async () => {
  const { impl, calls } = fakeFetch({
    "https://news.example/robots.txt": { body: "User-agent: *\nDisallow: /members/" },
    "https://news.example/story": { status: 302, location: "/members/login?next=/story" },
    "https://news.example/members/login?next=/story": { body: "<article><p>LOGIN WALL</p></article>" },
  });
  const got = await fetchPageBody("https://news.example/story", { fetchImpl: impl });
  assert.equal(got.text, "");
  assert.match(got.error, /redirected to a page robots\.txt does not allow/);
  assert.deepEqual(calls, ["https://news.example/robots.txt", "https://news.example/story"]);
});

test("a redirect to another site is never fetched; one on the same site is checked and followed", async () => {
  const off = fakeFetch({
    "https://news.example/story": { status: 301, location: "https://paywall.example/subscribe" },
  });
  const away = await fetchPageBody("https://news.example/story", { fetchImpl: off.impl });
  assert.match(away.error, /another site/);
  assert.equal(off.calls.some((u) => u.includes("paywall.example")), false);

  const same = fakeFetch({
    "https://news.example/s": { status: 301, location: "https://www.news.example/2026/s" },
    "https://www.news.example/robots.txt": { body: "User-agent: *\nAllow: /" },
    "https://www.news.example/2026/s": { body: "<article><p>Moved here.</p></article>" },
  });
  const ok = await fetchPageBody("https://news.example/s", { fetchImpl: same.impl });
  assert.deepEqual(ok, { text: "Moved here.", error: null });
  assert.ok(same.calls.includes("https://www.news.example/robots.txt"), "the new host's robots.txt is read too");
});

test("redirects stop after MAX_REDIRECTS hops, and a page is always fetched with redirect: manual", async () => {
  const seen = [];
  const impl = async (url, opts) => {
    seen.push(opts && opts.redirect);
    if (url.endsWith("/robots.txt")) return { ok: false, status: 404, headers: { get: () => null }, text: async () => "" };
    const n = Number(url.split("/").pop());
    return { ok: false, status: 302, headers: { get: () => `/${n + 1}` }, text: async () => "" };
  };
  const got = await fetchPageBody("https://loop.example/0", { fetchImpl: impl });
  assert.match(got.error, new RegExp(`more than ${MAX_REDIRECTS} redirects`));
  assert.ok(seen.filter((r) => r !== undefined).every((r) => r === "manual"));
});

/**
 * A reply whose body is a real ReadableStream that records whether it was
 * cancelled and how many chunks were pulled from it.
 */
function streamReply({ status = 200, headers = {}, chunks = [] }) {
  const state = { cancelled: false, pulled: 0 };
  let i = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (i >= chunks.length) { controller.close(); return; }
      state.pulled++;
      controller.enqueue(new TextEncoder().encode(chunks[i++]));
    },
    cancel() { state.cancelled = true; },
  }, { highWaterMark: 0 });
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const res = {
    ok: status >= 200 && status < 300, status, body,
    headers: { get: (h) => lower[h.toLowerCase()] ?? null },
    text: async () => { throw new Error("the body must be streamed, never read whole"); },
  };
  return { res, state };
}

/** robots.txt missing (allows everything); every other URL answers from `pages`. */
const siteWith = (pages) => async (url) =>
  url.endsWith("/robots.txt") ? { ok: false, status: 404, headers: { get: () => null }, text: async () => "" } : pages[url]();

test("a PDF reply is refused, not read, and its download is cancelled", async () => {
  const { res, state } = streamReply({ headers: { "Content-Type": "application/pdf" }, chunks: ["%PDF-1.7 SECRET"] });
  const got = await fetchPageBody("https://d.example/file.pdf", { fetchImpl: siteWith({ "https://d.example/file.pdf": () => res }) });
  assert.equal(got.text, "");
  assert.match(got.error, /not a web page \(application\/pdf\)/);
  assert.doesNotMatch(got.error, /SECRET/);
  assert.equal(state.cancelled, true);
  assert.equal(state.pulled, 0);
});

test("a reply with no content-type is refused too", async () => {
  const { res, state } = streamReply({ chunks: ["<p>x</p>"] });
  const got = await fetchPageBody("https://d.example/s", { fetchImpl: siteWith({ "https://d.example/s": () => res }) });
  assert.equal(got.text, "");
  assert.match(got.error, /not a web page/);
  assert.equal(state.cancelled, true);
});

test("an oversized HTML reply stops reading at MAX_PAGE_BYTES and is cancelled", async () => {
  assert.equal(MAX_PAGE_BYTES, 2 * 1024 * 1024);
  const chunk = "<p>" + "a".repeat(64 * 1024 - 7) + "</p>"; // 64 KB
  const total = 100; // 6.4 MB on offer, no content-length
  const { res, state } = streamReply({ headers: { "content-type": "text/html" }, chunks: Array(total).fill(chunk) });
  const got = await fetchPageBody("https://e.example/big", { fetchImpl: siteWith({ "https://e.example/big": () => res }) });
  assert.equal(got.text, "");
  assert.match(got.error, /larger than 2 MB/);
  assert.equal(state.cancelled, true);
  assert.ok(state.pulled < total, `stopped after ${state.pulled} of ${total} chunks`);
  assert.ok(state.pulled <= MAX_PAGE_BYTES / chunk.length + 1);
});

test("a content-length over the limit is refused before any of the body is read", async () => {
  const { res, state } = streamReply({
    headers: { "content-type": "text/html", "content-length": String(MAX_PAGE_BYTES + 1) },
    chunks: ["<p>x</p>"],
  });
  const got = await fetchPageBody("https://e.example/s", { fetchImpl: siteWith({ "https://e.example/s": () => res }) });
  assert.equal(got.text, "");
  assert.match(got.error, /larger than 2 MB/);
  assert.equal(state.cancelled, true);
  assert.equal(state.pulled, 0);
});

test("a redirect to another site returns no text and cancels the redirect reply's body", async () => {
  const { res, state } = streamReply({ status: 302, headers: { location: "https://paywall.example/x" }, chunks: ["<p>moved</p>"] });
  const got = await fetchPageBody("https://f.example/s", { fetchImpl: siteWith({ "https://f.example/s": () => res }) });
  assert.equal(got.text, "");
  assert.match(got.error, /another site/);
  assert.equal(state.cancelled, true);
});

test("a followed same-site redirect cancels the redirect reply's body and reads the page", async () => {
  const hop = streamReply({ status: 301, headers: { location: "/new" }, chunks: ["<p>moved</p>"] });
  const page = streamReply({ headers: { "content-type": "text/html" }, chunks: ["<article><p>Arrived.</p></article>"] });
  const got = await fetchPageBody("https://f.example/old", {
    fetchImpl: siteWith({ "https://f.example/old": () => hop.res, "https://f.example/new": () => page.res }),
  });
  assert.deepEqual(got, { text: "Arrived.", error: null });
  assert.equal(hop.state.cancelled, true);
});

test("an HTTP 500 returns an error and cancels the body", async () => {
  const { res, state } = streamReply({ status: 500, headers: { "content-type": "text/html" }, chunks: ["<p>STACK TRACE</p>"] });
  const got = await fetchPageBody("https://g.example/s", { fetchImpl: siteWith({ "https://g.example/s": () => res }) });
  assert.deepEqual(got, { text: "", error: "HTTP 500" });
  assert.equal(state.cancelled, true);
});

test("a small HTML page in several chunks still returns its text", async () => {
  const { res, state } = streamReply({
    headers: { "content-type": "Application/XHTML+XML; charset=UTF-8" },
    chunks: ["<article><p>Caf", "\u00e9 opens.</p>", "<p>Two.</p></article>"],
  });
  const got = await fetchPageBody("https://h.example/s", { fetchImpl: siteWith({ "https://h.example/s": () => res }) });
  assert.deepEqual(got, { text: "Café opens.\n\nTwo.", error: null });
  assert.equal(state.cancelled, false);
});
