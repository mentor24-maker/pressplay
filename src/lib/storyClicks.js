/**
 * PressPlay Today — anonymous counts of readers sent to each outlet (PP-97).
 *
 * When a reader follows a headline from PressPlay to the outlet that wrote it,
 * we save one row per browser, story and day (Mountain time): the day, a random
 * id kept in the reader's own browser, the story's permanent feed id (`guid`)
 * and its outlet and headline. No name, email, IP address or account. The
 * browser sends only the story's number and its random id; the database looks
 * up the outlet and headline itself, so nobody can invent them. The rows are
 * private (supabase/schema.sql); only the server reads and writes them.
 */
import { REPORT_DAYS, daysEnding, mountainDay, sameSite } from "./gameEvents.js";

export { sameSite };
/** The recorder is open to anyone, so a flood stops here instead of filling the database. */
export const MAX_CLICKS_PER_DAY = 1000;

/** Whether a mouse button, seen on an `auxclick`, opens the link: only the middle button (1). A right-click (2) just opens the browser's menu and opens nothing, so it must not count. */
export function countsAuxButton(button) {
  return button === 1;
}
const MAX_BODY = 200;
const PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A request body as { story, visitor }, or null when anything about it is wrong. */
export function parseClick(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  const { story, visitor } = body ?? {};
  if (!Number.isSafeInteger(story) || story < 1) return null;
  if (typeof visitor !== "string" || !UUID.test(visitor)) return null;
  return { story, visitor };
}

/**
 * Saves one click: { ok: true }, { ok: true, full: true } past the day's limit,
 * { ok: true, unknown: true } for a story that does not exist or is hidden, or
 * { ok: false, error }. The look-up, the check and the save are one step in the
 * database (save_story_click in supabase/schema.sql).
 */
export async function saveClick(supabase, click, now = new Date()) {
  const { data, error } = await supabase.rpc("save_story_click", {
    p_story: click.story, p_visitor: click.visitor, p_day: mountainDay(now), p_max: MAX_CLICKS_PER_DAY,
  });
  if (error) return { ok: false, error: error.message };
  if (data === "full") return { ok: true, full: true };
  if (data === "unknown") return { ok: true, unknown: true };
  return data === "saved" ? { ok: true } : { ok: false, error: "the database gave no clear answer" };
}

/**
 * The report's numbers, from rows of { guid, source, title, day } (any order).
 * A story is told apart by its `guid`; if its headline was edited between
 * clicks, the newest headline shows.
 */
export function summarise(rows, days) {
  const inWindow = new Set(days);
  const byOutlet = new Map();
  const byStory = new Map();
  const perDay = new Map();
  let total = 0;
  for (const { guid, source, title, day } of rows) {
    if (!inWindow.has(day)) continue;
    total += 1;
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    const o = byOutlet.get(source) ?? { outlet: source, clicks: 0, stories: new Set() };
    o.clicks += 1; o.stories.add(guid); byOutlet.set(source, o);
    const s = byStory.get(guid) ?? { guid, headline: title, outlet: source, clicks: 0, last: day };
    s.clicks += 1;
    if (day >= s.last) { s.last = day; s.headline = title; s.outlet = source; }
    byStory.set(guid, s);
  }
  return {
    total,
    outlets: [...byOutlet.values()].map((o) => ({ outlet: o.outlet, clicks: o.clicks, stories: o.stories.size })).sort((a, b) => b.clicks - a.clicks || a.outlet.localeCompare(b.outlet)),
    stories: [...byStory.values()].sort((a, b) => b.clicks - a.clicks || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) || a.guid.localeCompare(b.guid)),
    hitLimit: [...perDay.values()].some((n) => n >= MAX_CLICKS_PER_DAY),
  };
}

/** The last 30 days' report: { report } or { error }. Reads every page of rows, so counts do not stop at 1,000. */
export async function readClicks(supabase, now = new Date()) {
  const days = daysEnding(mountainDay(now), REPORT_DAYS);
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("story_clicks").select("guid,source,title,day").gte("day", days[0]).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error?.message || "no answer", code: error?.code };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { report: summarise(rows, days) };
}
