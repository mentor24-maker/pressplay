import test from "node:test";
import assert from "node:assert/strict";
import { safeLink, escapeHtml, orderStories, defaultSubject, defaultIntro, dayLabel, toHtml, toText } from "./newsletterDraft.js";

const row = (n, extra = {}) => ({ guid: `g${n}`, title: `Headline ${n}`, url: `https://example.com/${n}`, source: `Outlet ${n}`, snippet: `Snippet ${n}`, hidden_at: null, ...extra });
const picks = [3, 1, 5, 2, 4].map((n, i) => ({ slot: i + 1, story_guid: `g${n}` }));

test("five picks, saved out of order, come back in slot order with everything credited and linked", () => {
  const rows = [1, 2, 3, 4, 5].map((n) => row(n));
  const { stories, leftOut } = orderStories(picks, rows);
  assert.equal(leftOut, 0);
  assert.deepEqual(stories.map((s) => s.guid), ["g3", "g1", "g5", "g2", "g4"]);
  const html = toHtml({ intro: "Hello", stories });
  const text = toText({ intro: "Hello", stories });
  for (const s of stories) {
    for (const piece of [s.title, s.snippet, s.source]) {
      assert.ok(html.includes(piece), `html has ${piece}`);
      assert.ok(text.includes(piece), `text has ${piece}`);
    }
    assert.ok(html.includes(`href="${s.url}"`));
    assert.ok(text.includes(s.url));
  }
  assert.ok(html.indexOf("Headline 3") < html.indexOf("Headline 1"));
  assert.ok(text.indexOf("Headline 5") < text.indexOf("Headline 2"));
  assert.equal(defaultSubject(stories), "Today's Five: Headline 3");
});

test("no picks gives no stories and a plain subject", () => {
  const { stories, leftOut } = orderStories([], []);
  assert.deepEqual(stories, []);
  assert.equal(leftOut, 0);
  assert.equal(defaultSubject(stories), "Today's Five");
});

test("a hidden story, or one that cannot be found, is left out and counted", () => {
  const rows = [row(1), row(2, { hidden_at: "2026-12-27T10:00:00Z" }), row(3)];
  const { stories, leftOut } = orderStories([{ slot: 1, story_guid: "g1" }, { slot: 2, story_guid: "g2" }, { slot: 3, story_guid: "g3" }, { slot: 4, story_guid: "gone" }], rows);
  assert.deepEqual(stories.map((s) => s.guid), ["g1", "g3"]);
  assert.equal(leftOut, 2);
});

test("a story with an empty snippet shows none", () => {
  const { stories } = orderStories([{ slot: 1, story_guid: "g1" }], [row(1, { snippet: null })]);
  const html = toHtml({ intro: "", stories });
  const text = toText({ intro: "", stories });
  assert.ok(!html.includes("null") && !html.includes("undefined"));
  assert.equal(text, "1. Headline 1\nOutlet 1\nhttps://example.com/1\n");
  assert.equal((html.match(/<p /g) || []).length, 1, "only the outlet line");
});

test("headlines, snippets, outlets and the typed introduction cannot add markup", () => {
  const nasty = `<script>alert("x")</script> & "q" 'a'`;
  const { stories } = orderStories([{ slot: 1, story_guid: "g1" }], [row(1, { title: nasty, snippet: nasty, source: nasty, url: `https://example.com/a"onmouseover="x` })]);
  const html = toHtml({ intro: nasty, stories });
  assert.ok(!html.includes("<script"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&amp;") && html.includes("&quot;q&quot;") && html.includes("&#39;a&#39;"));
  assert.ok(!/href="[^"]*"onmouseover/.test(html));
  assert.equal(escapeHtml(`<&>"'`), "&lt;&amp;&gt;&quot;&#39;");
  // the plain text carries the words as written
  assert.ok(toText({ intro: nasty, stories }).includes(nasty));
});

test("only http and https addresses become links", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "ftp://x.com/a", "mailto:a@b.com", "//example.com", "not a url", "", null, undefined, 5]) assert.equal(safeLink(bad), null, String(bad));
  assert.equal(safeLink(" https://example.com/a?b=1 "), "https://example.com/a?b=1");
  assert.equal(safeLink("http://example.com/"), "http://example.com/");
  const { stories } = orderStories([{ slot: 1, story_guid: "g1" }], [row(1, { url: "javascript:alert(1)" })]);
  const html = toHtml({ intro: "", stories });
  assert.ok(!html.includes("<a ") && !html.includes("javascript"));
  assert.ok(html.includes("Headline 1"));
  assert.ok(!toText({ intro: "", stories }).includes("javascript"));
});

test("the introduction's paragraphs and line breaks carry through, and the starting wording names the day", () => {
  const html = toHtml({ intro: "One\nstill one\n\nTwo", stories: [] });
  assert.equal((html.match(/<p /g) || []).length, 2);
  assert.ok(html.includes("One<br>still one"));
  assert.equal(dayLabel("2026-12-28"), "Monday, December 28, 2026");
  assert.equal(dayLabel("nonsense"), "");
  assert.ok(defaultIntro("2026-12-28").includes("Monday, December 28, 2026"));
  assert.ok(!defaultIntro("bad").includes("undefined"));
  assert.ok(defaultIntro("2026-12-28").includes("today's five stories"));
  assert.ok(defaultIntro("2026-12-28", 4).includes("today's four stories"));
  assert.ok(defaultIntro("2026-12-28", 1).includes("Here is today's one story"));
  assert.ok(toText({ intro: "Changed intro", stories: [] }).startsWith("Changed intro"));
});
