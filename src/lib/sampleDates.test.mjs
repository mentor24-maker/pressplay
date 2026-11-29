import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shiftPubDates } from "./sampleDates.js";
import { ingestXml } from "./ingest.js";

const dates = (xml) => [...xml.matchAll(/<pubDate>([^<]*)<\/pubDate>/g)].map((m) => Date.parse(m[1]));
const xml = `<rss><channel>
<item><title>a</title><pubDate>Sun, 26 Jul 2026 21:22:21 GMT</pubDate></item>
<item><title>b</title><pubDate>Sun, 26 Jul 2026 18:22:21 GMT</pubDate></item>
<item><title>c</title><pubDate>Wed, 22 Jul 2026 23:22:21 GMT</pubDate></item>
<item><title>d</title></item>
</channel></rss>`;

test("shiftPubDates puts the newest date the given hours before now and keeps the gaps", () => {
  const now = Date.parse("2031-03-04T12:00:00Z");
  const before = dates(xml);
  const after = dates(shiftPubDates(xml, now, 3));
  assert.equal(after.length, 3);
  assert.equal(Math.max(...after), now - 3 * 36e5);
  for (let i = 1; i < before.length; i++) assert.equal(after[0] - after[i], before[0] - before[i]);
});

test("shiftPubDates leaves text without dates unchanged", () => {
  assert.equal(shiftPubDates("<rss><item><title>x</title></item></rss>"), "<rss><item><title>x</title></item></rss>");
});

test("the shifted sample feed keeps exactly the two fresh stories, on any day", async () => {
  const sample = readFileSync(new URL("../../scripts/sample/sample-feed.xml", import.meta.url), "utf8");
  for (const now of [Date.parse("2026-11-28T00:00:00Z"), Date.parse("2040-01-01T09:30:00Z")]) {
    const rows = await ingestXml(shiftPubDates(sample, now), { name: "Sample Wire", category: "top" }, now);
    assert.deepEqual(rows.map((r) => r.title).sort(), [
      "Chipmaker posts record quarter as AI demand surges",
      "City council approves $210M transit expansion after marathon session",
    ]);
  }
});
