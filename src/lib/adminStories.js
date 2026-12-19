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

/** Rows per page: Supabase stops at 1,000 rows without an error. Same as events.js. */
export const PAGE_ROWS = 1000;

/**
 * Run one `.in()` lookup over `values`, `batch` values per request, and read
 * every page of each request (`.range`) until a short page comes back, so
 * no row is dropped at Supabase's 1,000-row cap. `query(batch)` must return
 * a query builder with a stable order. Returns { rows } or { error }.
 *
 * No `@/` imports, so `node --test` can load it with a fake client.
 */
export async function readInPages(values, query, { batch = 50, pageRows = PAGE_ROWS } = {}) {
  const rows = [];
  for (let i = 0; i < values.length; i += batch) {
    const slice = values.slice(i, i + batch);
    for (let from = 0; ; from += pageRows) {
      const { data, error } = await query(slice).range(from, from + pageRows - 1);
      if (error) return { error };
      rows.push(...(data || []));
      if (!data || data.length < pageRows) break;
    }
  }
  return { rows };
}

/**
 * Hide or unhide one story (PP-56). Sets `hidden_at` to now (hide) or null
 * (unhide) on the one row, then READS IT BACK and says so if the value did
 * not stick, never a success on an unchecked write.
 *
 * Returns { ok: true } or { ok: false, error }. Never throws on a database
 * error. No `@/` imports, so `node --test` can load it with a fake client.
 *
 * @param {object} supabase
 * @param {string} guid  the story's guid
 * @param {boolean} hide true to hide, false to show again
 * @param {() => Date} [now]
 */
export async function setStoryHidden(supabase, guid, hide, now = () => new Date()) {
  if (typeof guid !== "string" || !guid) return { ok: false, error: "No story was named." };
  const value = hide ? now().toISOString() : null;
  const wrote = await supabase.from("stories").update({ hidden_at: value }).eq("guid", guid).select("guid");
  if (wrote.error) return { ok: false, error: `Could not ${hide ? "hide" : "unhide"} the story: ${wrote.error.message}` };
  if (!wrote.data || !wrote.data.length) return { ok: false, error: "That story no longer exists." };
  const back = await supabase.from("stories").select("hidden_at").eq("guid", guid).maybeSingle();
  if (back.error) return { ok: false, error: `The change was sent but could not be read back: ${back.error.message}` };
  const stuck = back.data && (hide ? !!back.data.hidden_at : back.data.hidden_at == null);
  if (!stuck) return { ok: false, error: `The story did not ${hide ? "hide" : "unhide"}: the database still shows the old value.` };
  return { ok: true };
}
