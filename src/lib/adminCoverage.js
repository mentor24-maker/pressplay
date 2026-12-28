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

/**
 * @param {object} p
 * @param {string} p.outlet            the picked outlet
 * @param {string[]} p.outlets         every local outlet's name
 * @param {{guid,title,url,source,published_at}[]} p.stories  stories to compare (any source; the function keeps only other local outlets inside the window)
 * @param {{story_guid,event_key}[]} p.links  event links of those stories
 * @param {Iterable<string>} p.covered event keys the picked outlet has a story on, of any age
 * @param {number} [p.now]  ms
 * @returns {{ rows: {eventKey,title,url,outlets:string[],count:number,firstAt:string}[], unmatched: number }}
 */
export function missedEvents({ outlet, outlets, stories, links, covered, now = Date.now(), hours = WINDOW_HOURS }) {
  const since = now - hours * 3600 * 1000;
  const eventOf = new Map(links.map((l) => [l.story_guid, l.event_key]));
  const have = new Set(covered);
  const events = new Map(); // event_key -> { first story, outlet names }
  const noEvent = new Set();
  for (const s of stories) {
    if (s.source === outlet || !outlets.includes(s.source)) continue;
    const at = Date.parse(s.published_at);
    if (Number.isNaN(at) || at < since || at > now) continue;
    const key = eventOf.get(s.guid);
    if (key === undefined) { noEvent.add(s.guid); continue; }
    if (have.has(key)) continue;
    const e = events.get(key) || { first: s, firstAt: at, names: new Set() };
    e.names.add(s.source);
    if (at < e.firstAt) { e.first = s; e.firstAt = at; }
    events.set(key, e);
  }
  const rows = [...events].map(([eventKey, e]) => ({
    eventKey,
    title: e.first.title,
    url: e.first.url,
    outlets: [...e.names].sort((a, b) => a.localeCompare(b)),
    count: e.names.size,
    firstAt: e.first.published_at,
    at: e.firstAt,
  }));
  rows.sort((a, b) => b.count - a.count || b.at - a.at);
  return { rows: rows.map(({ at, ...r }) => r), unmatched: noEvent.size };
}
