/**
 * Today's Five, the admin side (PP-52): save an editor's five picks for the
 * day and read them back. Plain functions with no `@/` imports, so
 * `node --test` can load them; the database client is passed in.
 *
 * Saving checks the picks with `checkPicks` (PP-24) against the stories' real
 * publication times, replaces the day's rows, then reads them back and
 * compares. Nothing here throws: every outcome is `{ ok: true }` or
 * `{ ok: false, error, problems? }`.
 */
import { checkPicks, SLOTS } from "./todaysFive.js";
import { STORY_TIME_ZONE } from "./storyTime.js";

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: STORY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day `now` falls in, in Mountain time, as "YYYY-MM-DD" (the `day` column's value). */
export function mountainDay(now = new Date()) {
  const p = Object.fromEntries(DAY.formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** "3 hours ago", "35 minutes ago", "just now": how long ago a story was published. */
export function agoLabel(publishedAt, now = Date.now()) {
  const at = new Date(publishedAt).getTime();
  if (!Number.isFinite(at)) return "";
  const minutes = Math.floor((now - at) / 6e4);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

/** Today's saved picks as a list of { slot, story_guid }, slot order; { error } when the read fails. */
export async function readPicks(db, day) {
  const res = await db.from("todays_five").select("slot,story_guid").eq("day", day).order("slot");
  if (res.error) return { error: `Could not read today's picks: ${res.error.message || "unknown error"}` };
  return { picks: (res.data || []).map((r) => ({ slot: r.slot, story_guid: r.story_guid })) };
}

function sameAsSent(rows, picks) {
  if (rows.length !== picks.length) return false;
  const bySlot = new Map(rows.map((r) => [r.slot, r.story_guid]));
  return picks.every((p) => bySlot.get(p.slot) === p.story_guid);
}

/**
 * Save the five picks for `day`. `guids` is the list of story guids by slot
 * (index 0 is slot 1); an empty entry is an empty slot. `userId` is the
 * signed-in person; `now` the current time (ms or Date).
 */
export async function savePicks(db, { day, guids, userId, now = Date.now() }) {
  if (!Array.isArray(guids) || guids.length !== SLOTS) return { ok: false, error: `Today's Five needs ${SLOTS} slots.` };
  if (!userId) return { ok: false, error: "Sign-in required." };
  const chosen = guids.map((g, i) => ({ slot: i + 1, story_guid: typeof g === "string" ? g.trim() : "" })).filter((p) => p.story_guid);

  // The stories' real times come from the database, never from the form.
  let known = new Map();
  if (chosen.length) {
    const found = await db.from("stories").select("guid,published_at,category,hidden_at").in("guid", [...new Set(chosen.map((p) => p.story_guid))]);
    if (found.error) return { ok: false, error: `Could not look up the stories: ${found.error.message || "unknown error"}` };
    known = new Map((found.data || []).map((s) => [s.guid, s]));
  }
  const extra = [];
  const picks = chosen.map((p) => {
    const s = known.get(p.story_guid);
    if (!s) extra.push(`Story "${p.story_guid}" was not found.`);
    else if (s.hidden_at) extra.push(`Story "${p.story_guid}" is hidden.`);
    else if (s.category !== "top") extra.push(`Story "${p.story_guid}" is not a top story.`);
    return { ...p, published_at: s ? s.published_at : null };
  });
  const checked = checkPicks(picks, now);
  // An unknown story is already named in `extra`; skip checkPicks's "no readable time" for it.
  const problems = [...(checked.ok ? [] : checked.problems.filter((c) => !c.includes("no readable publication time"))), ...extra];
  if (problems.length) return { ok: false, error: problems.join(" "), problems };

  const before = await readPicks(db, day);
  if (before.error) return { ok: false, error: before.error };

  const stamp = new Date(typeof now === "number" ? now : now.getTime()).toISOString();
  const rows = picks.map((p) => ({ day, slot: p.slot, story_guid: p.story_guid, picked_by: userId, picked_at: stamp }));

  // Replace the day's rows: a swap of two stories between slots cannot be an upsert, since a story may appear once a day.
  const removed = await db.from("todays_five").delete().eq("day", day);
  if (removed.error) return { ok: false, error: `Could not replace today's picks: ${removed.error.message || "unknown error"}. Nothing was saved.` };
  const added = await db.from("todays_five").insert(rows);
  if (added.error) {
    const restored = await restore(db, day, before.picks, userId, stamp);
    return { ok: false, error: `Could not save today's picks: ${added.error.message || "unknown error"}. ${restored}` };
  }

  const after = await readPicks(db, day);
  if (after.error) return { ok: false, error: `Saved, but could not confirm it: ${after.error}` };
  if (!sameAsSent(after.picks, picks)) {
    return { ok: false, error: "The picks read back do not match what was sent, so they may not have saved. Reload the page and check today's five." };
  }
  return { ok: true };
}

/** After a failed insert, put the old rows back; says in plain words how that went. */
async function restore(db, day, previous, userId, stamp) {
  if (!previous.length) return "Today has no picks saved.";
  const back = await db.from("todays_five").insert(previous.map((p) => ({ day, slot: p.slot, story_guid: p.story_guid, picked_by: userId, picked_at: stamp })));
  return back.error
    ? "The earlier picks could not be put back either: today may have fewer than five. Open the page and save five picks again."
    : "The earlier picks were put back.";
}
