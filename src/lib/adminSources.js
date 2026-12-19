/**
 * PressPlay Today — the admin Sources page's rules (PP-55).
 *
 * One row per feed in data/feeds.json: how many of its stories were added in
 * the last 24 hours, when its newest story was published, and whether it has
 * gone quiet (nothing added in 24 hours). Plain functions, no `@/` imports,
 * so `node --test` can load it.
 */
export const QUIET_HOURS = 24;
export const QUIET_MESSAGE = "Quiet: nothing new in 24 hours";

/** Count stored stories by source: [{ source }] -> Map(source -> count). */
export function countBySource(stories) {
  const counts = new Map();
  for (const s of stories || []) counts.set(s.source, (counts.get(s.source) || 0) + 1);
  return counts;
}

/**
 * One row per feed, in the feeds' own order.
 * `recentCounts`: Map(source -> stories added in the last 24 hours).
 * `newest`: Map(source -> newest published_at, or missing when none stored).
 * A feed with nothing added in 24 hours (or nothing stored at all) is quiet.
 */
export function sourceRows(feeds, recentCounts, newest) {
  return (feeds || []).map((feed) => {
    const added = recentCounts.get(feed.name) || 0;
    return {
      name: feed.name,
      category: feed.category,
      fullCopyAllowed: feed.fullCopy?.allowed === true,
      added,
      newestPublishedAt: newest.get(feed.name) || null,
      quiet: added === 0,
    };
  });
}
