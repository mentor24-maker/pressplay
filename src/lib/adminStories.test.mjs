import { test } from "node:test";
import assert from "node:assert/strict";
import { outletCounts } from "./adminStories.js";

test("adminStories: a story with no event counts as 1 outlet", () => {
  const counts = outletCounts([{ guid: "a", source: "AP" }], []);
  assert.equal(counts.get("a"), 1);
});

test("adminStories: counts distinct outlets, not stories, on one event", () => {
  const stories = [
    { guid: "a", source: "AP" },
    { guid: "b", source: "AP" },
    { guid: "c", source: "BBC" },
  ];
  const links = [
    { story_guid: "a", event_key: "e1" },
    { story_guid: "b", event_key: "e1" },
    { story_guid: "c", event_key: "e1" },
  ];
  const counts = outletCounts(stories, links);
  assert.equal(counts.get("a"), 2);
  assert.equal(counts.get("b"), 2);
  assert.equal(counts.get("c"), 2);
});

test("adminStories: events are counted apart from each other", () => {
  const stories = [
    { guid: "a", source: "AP" },
    { guid: "b", source: "BBC" },
    { guid: "c", source: "NPR" },
    { guid: "d", source: "AP" },
  ];
  const links = [
    { story_guid: "a", event_key: "e1" },
    { story_guid: "b", event_key: "e1" },
    { story_guid: "c", event_key: "e2" },
  ];
  const counts = outletCounts(stories, links);
  assert.deepEqual([...counts], [["a", 2], ["b", 2], ["c", 1], ["d", 1]]);
});

test("adminStories: a link to a story outside the list adds nothing", () => {
  const counts = outletCounts(
    [{ guid: "a", source: "AP" }],
    [{ story_guid: "a", event_key: "e1" }, { story_guid: "old", event_key: "e1" }],
  );
  assert.equal(counts.get("a"), 1);
});
