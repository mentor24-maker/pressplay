/**
 * PressPlay Today — the Missed Stories page's matching (PP-96).
 *
 * Pick one local outlet; list the events other LOCAL outlets ran in the last
 * 48 hours that the picked outlet has no story on at all. Pure functions, no
 * database, no `@/` imports, so `node --test` can load them.
 *
 * Rules (the ticket's own):
 * - Only local outlets (feeds whose category is `loc`) count, on both sides.
 * - The picked outlet's own story on an event counts as coverage whatever its
 *   age: running a story first is not missing it. The caller passes the event
 *   keys of ALL the outlet's stories, not just the recent ones.
 * - A hidden story still counts: the outlet did publish it.
 * - A recent story with no event cannot be compared; it is counted, not listed.
 */

export const WINDOW_HOURS = 48;
export const LOCAL_CATEGORY = "loc";

/** The names of the local feeds, in the file's order, each once. Read from data/feeds.json by the page, never typed. */
export function localOutlets(feeds) {
  const names = [];
  for (const f of Array.isArray(feeds) ? feeds : []) {
    if (f && f.category === LOCAL_CATEGORY && typeof f.name === "string" && !names.includes(f.name)) names.push(f.name);
  }
  return names;
}

/** The picked outlet, or null when nothing is picked or the name is not a local outlet. */
export function cleanOutlet(value, outlets) {
  const name = Array.isArray(value) ? value[0] : value;
  return typeof name === "string" && outlets.includes(name) ? name : null;
}

/** The feed reader stores stories up to this many hours ahead on purpose (FUTURE_ALLOWANCE_HOURS in ingest.js). */
export const FUTURE_ALLOWANCE_HOURS = 1;

/**
 * An event is LISTED when at least one other local outlet has a story on it inside the window; its row is then
 * built from EVERY other local outlet's story on it, of any age, so the first outlet, headline, time and count
 * are the true ones.
 *
 * @param {object} p
 * @param {string} p.outlet            the picked outlet
 * @param {string[]} p.outlets         every local outlet's name
 * @param {{guid,title,url,source,published_at}[]} p.stories  other local outlets' stories: the recent ones plus every story, of any age, on the events they are on
 * @param {{story_guid,event_key}[]} p.links  event links of those stories
 * @param {Iterable<string>} p.covered event keys the picked outlet has a story on, of any age
 * @param {number} [p.ownUnmatched]    the picked outlet's recent stories that have no event yet
 * @param {number} [p.now]  ms
 * @returns {{ rows: {eventKey,title,url,outlets:string[],count:number,firstAt:string}[], unmatched: number, ownUnmatched: number, compared: number }}
 *   unmatched = other outlets' recent stories with no event; compared = events with a recent story that were checked
 */
export function missedEvents({ outlet, outlets, stories, links, covered, ownUnmatched = 0, now = Date.now(), hours = WINDOW_HOURS }) {
  const since = now - hours * 3600 * 1000;
  const until = now + FUTURE_ALLOWANCE_HOURS * 3600 * 1000;
  const eventOf = new Map(links.map((l) => [l.story_guid, l.event_key]));
  const have = new Set(covered);
  const events = new Map(); // event_key -> { first story, outlet names, recent }
  const noEvent = new Set();
  for (const s of stories) {
    if (s.source === outlet || !outlets.includes(s.source)) continue;
    const at = Date.parse(s.published_at);
    if (Number.isNaN(at) || at > until) continue;
    const recent = at >= since;
    const key = eventOf.get(s.guid);
    if (key === undefined) { if (recent) noEvent.add(s.guid); continue; }
    const e = events.get(key) || { first: s, firstAt: at, names: new Set(), recent: false };
    e.names.add(s.source);
    if (recent) e.recent = true;
    if (at < e.firstAt) { e.first = s; e.firstAt = at; }
    events.set(key, e);
  }
  const compared = [...events.values()].filter((e) => e.recent).length;
  const rows = [...events]
    .filter(([key, e]) => e.recent && !have.has(key))
    .map(([eventKey, e]) => ({
      eventKey,
      title: e.first.title,
      url: e.first.url,
      outlets: [...e.names].sort((a, b) => a.localeCompare(b)),
      count: e.names.size,
      firstAt: e.first.published_at,
      at: e.firstAt,
    }));
  rows.sort((a, b) => b.count - a.count || b.at - a.at);
  return { rows: rows.map(({ at, ...r }) => r), unmatched: noEvent.size, ownUnmatched, compared };
}
