/**
 * PressPlay Today — anonymous counts of what readers do with a game (PP-90).
 *
 * The sample newspaper page records four things, each at most once per browser
 * per day (Mountain time): the page was opened (view), the quiz was started
 * (start) and finished (finish), and a link back into the story was followed
 * (story). `visitor` is a random id kept in the reader's own browser: no name,
 * email, IP address or account. The rows are private (supabase/schema.sql);
 * only the server reads and writes them.
 */
import { STORY_TIME_ZONE } from "./storyTime.js";

export const TRACKED_GAMES = Object.freeze(["courier-quiz"]);
export const EVENT_KINDS = Object.freeze(["view", "start", "finish", "story"]);
/** The recorder is open to anyone, so a flood stops here instead of filling the database. */
export const MAX_EVENTS_PER_DAY = 1000;
export const REPORT_DAYS = 30;
const MAX_BODY = 300;
const PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: STORY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** The Mountain-time date, "2026-12-27". */
export const mountainDay = (now = new Date()) => DAY.format(now);

/** The `count` dates ending with `last`, oldest first. */
export function daysEnding(last, count = REPORT_DAYS) {
  const end = Date.parse(`${last}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(end - (count - 1 - i) * 86400000).toISOString().slice(0, 10));
}

/** A request body as { game, kind, visitor }, or null when anything about it is wrong. */
export function parseEvent(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  const { game, kind, visitor } = body ?? {};
  if (!TRACKED_GAMES.includes(game) || !EVENT_KINDS.includes(kind)) return null;
  if (typeof visitor !== "string" || !UUID.test(visitor)) return null;
  return { game, kind, visitor };
}

/** True only when the browser says the request came from a page on this same site. */
export function sameSite(origin, host) {
  try { return Boolean(host) && new URL(origin).host === host; } catch { return false; }
}

/** Saves one event. { ok: true }, { ok: true, full: true } past the day's limit, or { ok: false, error }. */
export async function saveEvent(supabase, event, now = new Date()) {
  const day = mountainDay(now);
  const { count, error } = await supabase.from("game_events").select("id", { count: "exact", head: true }).eq("game", event.game).eq("day", day);
  if (error || typeof count !== "number") return { ok: false, error: error?.message || "the day's count could not be read" };
  if (count >= MAX_EVENTS_PER_DAY) return { ok: true, full: true };
  const saved = await supabase.from("game_events").upsert({ ...event, day }, { onConflict: "game,visitor,day,kind", ignoreDuplicates: true });
  return saved.error ? { ok: false, error: saved.error.message } : { ok: true };
}

/**
 * The report's numbers, from rows of { visitor, kind, day }. People are counted
 * once however often they play; `daily` counts each day's players.
 */
export function summarise(rows, days) {
  const people = { view: new Set(), start: new Set(), finish: new Set(), story: new Set() };
  const daysPlayed = new Map();
  const perDay = new Map(days.map((d) => [d, new Set()]));
  const rowsPerDay = new Map();
  for (const { visitor, kind, day } of rows) {
    if (!perDay.has(day) || !people[kind]) continue;
    people[kind].add(visitor);
    rowsPerDay.set(day, (rowsPerDay.get(day) ?? 0) + 1);
    if (kind === "start") {
      perDay.get(day).add(visitor);
      daysPlayed.set(visitor, (daysPlayed.get(visitor) ?? new Set()).add(day));
    }
  }
  return {
    readers: people.view.size,
    players: people.start.size,
    finished: people.finish.size,
    cameBack: [...daysPlayed.values()].filter((d) => d.size > 1).length,
    toStory: people.story.size,
    daily: days.map((day) => ({ day, players: perDay.get(day).size })),
    hitLimit: [...rowsPerDay.values()].some((n) => n >= MAX_EVENTS_PER_DAY),
  };
}

/** The last 30 days' report for a game: { report } or { error }. */
export async function readReport(supabase, game, now = new Date()) {
  const days = daysEnding(mountainDay(now));
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("game_events").select("visitor,kind,day").eq("game", game).gte("day", days[0]).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error?.message || "no answer" };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { report: summarise(rows, days) };
}

/**
 * An INVENTED month, to show what the report looks like with a paper's worth of
 * readers. Not results from anywhere and not a forecast; the page says so
 * beside the figures.
 */
const EXAMPLE_PLAYERS = [21, 24, 19, 26, 31, 38, 34, 27, 29, 25, 33, 36, 44, 39, 30, 34, 31, 37, 41, 49, 43, 35, 38, 36, 42, 45, 52, 47, 39, 43];
export const EXAMPLE_REPORT = Object.freeze({
  readers: 4180, players: 612, finished: 441, cameBack: 148, toStory: 203,
  daily: EXAMPLE_PLAYERS.map((players, i) => ({ label: `Day ${i + 1}`, players })),
  hitLimit: false,
});
