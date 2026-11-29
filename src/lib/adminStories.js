/**
 * PressPlay Today — the outlet count on the /admin page (PP-21).
 *
 * For each story: how many DISTINCT outlets (`source`) cover its event,
 * among the stories passed in (the page passes only stories inside its
 * 48-hour window). Two stories from one outlet in one event count once.
 * A story with no event counts as 1: itself.
 *
 * Pure: stories and their event links in, a Map of guid -> count out.
 * No database, no `@/` imports, so `node --test` can load it.
 *
 * @param {{guid: string, source: string}[]} stories
 * @param {{story_guid: string, event_key: string}[]} links
 * @returns {Map<string, number>}
 */
export function outletCounts(stories, links) {
  const eventOf = new Map(links.map((l) => [l.story_guid, l.event_key]));
  const outlets = new Map(); // event_key -> Set of sources
  for (const s of stories) {
    const key = eventOf.get(s.guid);
    if (key === undefined) continue;
    if (!outlets.has(key)) outlets.set(key, new Set());
    outlets.get(key).add(s.source);
  }
  const counts = new Map();
  for (const s of stories) {
    const key = eventOf.get(s.guid);
    counts.set(s.guid, key === undefined ? 1 : Math.max(1, outlets.get(key).size));
  }
  return counts;
}
