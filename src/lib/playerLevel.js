/**
 * PressPlay Today — a player's level (PP-128).
 *
 * A player's level comes from their points total (the sum of their rows in `point_events`, negative ones too) and the
 * ladder in `game_levels`. The highest level ever reached is kept in `profiles.top_level`: it only ever goes up, so a
 * correction or a changed ladder never takes a level away. `raiseTopLevels` is what raises it; the code that adds points
 * (awardPlayer in pointsEarned.js, payPrediction in predictionPoints.js) calls it after saving.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
const PAGE = 1000;
const PLAYERS_AT_ONCE = 50;

/** Every row of a query, a page at a time (the database returns at most 1,000 at once). `build()` returns a fresh query each call. */
async function readAll(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { rows };
  }
}

/** The ladder, lowest first, as { id, name, min_points }; levels with a missing or bad number are left out. */
export function sortLevels(levels) {
  return (Array.isArray(levels) ? levels : [])
    .filter((l) => l && Number.isSafeInteger(l.min_points) && l.min_points >= 0)
    .slice()
    .sort((a, b) => a.min_points - b.min_points);
}

/** The highest level a total has reached, or null (no ladder, or a total below the first level). */
export function levelFor(total, levels) {
  let found = null;
  for (const l of sortLevels(levels)) if (Number.isFinite(total) && total >= l.min_points) found = l;
  return found;
}

/**
 * What the dashboard shows for a level: { level, next, into, span, percent, toNext, top }.
 * - `level` is the higher of the saved one (`savedId`, from profiles.top_level) and the one the total earns.
 * - `next` is the level above it, or null at the top; then `percent` is 100 and `toNext` is 0.
 * - `into` is the points past the level's start (never below 0), `span` the points from this level to the next.
 */
export function levelProgress(total, levels, savedId = null) {
  const ladder = sortLevels(levels);
  if (ladder.length === 0) return null;
  const earned = levelFor(total, ladder);
  const saved = ladder.find((l) => l.id === savedId) ?? null;
  const level = saved && (!earned || saved.min_points > earned.min_points) ? saved : (earned ?? ladder[0]);
  const next = ladder.find((l) => l.min_points > level.min_points) ?? null;
  const safe = Number.isFinite(total) ? total : 0;
  const into = Math.max(0, safe - level.min_points);
  if (!next) return { level, next: null, into, span: 0, percent: 100, toNext: 0, top: true };
  const span = next.min_points - level.min_points;
  return { level, next, into, span, percent: Math.max(0, Math.min(100, Math.floor((100 * into) / span))), toNext: Math.max(0, next.min_points - safe), top: false };
}

/** The sum of each player's ledger rows (negative ones too): { totals: Map(playerId -> points) }, or { error }. A player with no rows totals 0. */
export async function readTotals(supabase, playerIds) {
  const totals = new Map(playerIds.map((id) => [id, 0]));
  for (let i = 0; i < playerIds.length; i += PLAYERS_AT_ONCE) {
    const chunk = playerIds.slice(i, i + PLAYERS_AT_ONCE);
    const rows = await readAll(() => supabase.from("point_events").select("player_id,points").in("player_id", chunk).order("id"));
    if (rows.error) return { error: rows.error };
    for (const r of rows.rows) totals.set(r.player_id, (totals.get(r.player_id) ?? 0) + r.points);
  }
  return { totals };
}

/**
 * Saves `target` as the player's highest level only where they hold none or a lower one (one guarded write), so it can
 * never lower a level, not even when two writes race. Returns the update's { data, error } (`data` is the rows changed).
 */
export function saveTopLevel(supabase, playerId, target, ladder) {
  const lower = sortLevels(ladder).filter((l) => l.min_points < target.min_points).map((l) => l.id);
  return supabase.from("profiles").update({ top_level: target.id }).eq("id", playerId)
    .or(["top_level.is.null", ...(lower.length ? [`top_level.in.(${lower.join(",")})`] : [])].join(","))
    .select("id");
}

/**
 * Raises each player's saved highest level to the one their total has reached. Never lowers one: the write itself only
 * replaces an empty or lower level, so two runs at once, or a correction that lowered a total, cannot take a level away.
 * Never throws; returns { ok: true, raised } or { error }.
 */
export async function raiseTopLevels(supabase, playerIds) {
  try {
    const ids = [...new Set((playerIds ?? []).filter(Boolean))];
    if (ids.length === 0) return { ok: true, raised: 0 };
    const levelRows = await supabase.from("game_levels").select("id,name,min_points");
    if (levelRows.error) return { error: levelRows.error.message };
    const ladder = sortLevels(levelRows.data);
    if (ladder.length === 0) return { ok: true, raised: 0 };
    const read = await readTotals(supabase, ids);
    if (read.error) return { error: read.error };
    const saved = new Map();
    for (let i = 0; i < ids.length; i += PLAYERS_AT_ONCE) {
      const { data, error } = await supabase.from("profiles").select("id,top_level").in("id", ids.slice(i, i + PLAYERS_AT_ONCE));
      if (error) return { error: error.message };
      for (const p of data ?? []) saved.set(p.id, p.top_level ?? null);
    }
    let raised = 0;
    const failures = [];
    for (const id of ids) {
      if (!saved.has(id)) continue; // no player profile (staff): nothing to keep
      const target = levelFor(read.totals.get(id), ladder);
      if (!target) continue;
      const held = ladder.find((l) => l.id === saved.get(id));
      if (held && held.min_points >= target.min_points) continue;
      const { data, error } = await saveTopLevel(supabase, id, target, ladder);
      if (error) failures.push(error.message);
      else raised += (data ?? []).length;
    }
    if (failures.length) return { error: `a player's highest level could not be saved: ${failures[0]}` };
    return { ok: true, raised };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}
