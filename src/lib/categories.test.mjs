import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORY_LABELS, categoryLabel } from "./categories.js";

const feeds = JSON.parse(
  readFileSync(new URL("../../data/feeds.json", import.meta.url), "utf8"),
).feeds;

test("data/feeds.json lists at least one feed", () => {
  assert.ok(Array.isArray(feeds) && feeds.length > 0);
});

test("every feed's category in data/feeds.json has a label", () => {
  const unlabelled = feeds
    .filter((f) => !Object.hasOwn(CATEGORY_LABELS, f.category))
    .map((f) => `${f.name}: ${JSON.stringify(f.category)}`);
  assert.deepEqual(unlabelled, [], `category codes with no label: ${unlabelled.join(", ")}`);
});

test("a known code returns its label", () => {
  assert.equal(categoryLabel("top"), "Top Story");
  assert.equal(categoryLabel("str"), CATEGORY_LABELS.str);
});

test("an unknown code comes back unchanged", () => {
  assert.equal(categoryLabel("zzz"), "zzz");
  assert.equal(categoryLabel("constructor"), "constructor");
  assert.equal(categoryLabel(undefined), undefined);
});
