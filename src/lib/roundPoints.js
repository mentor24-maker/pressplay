/**
 * PressPlay Today — what a round of a game has earned, for the player to see (PP-132).
 *
 * `roundEarnings` answers one question for the page: "for this round, what is owed, and what has the ledger been given?"
 *  - A signed-in player: the awards owed for the round come from `earnedAwards` (src/lib/pointsEarned.js), the one place the
 *    rules are written, and each is marked `paid` only when its row is in `point_events`. The points shown for a paid award
 *    are the ledger row's own. Nothing is guessed: an award not in the ledger yet is `paid: false`, and the page waits or
 *    says the points will show on the dashboard shortly.
 *  - A visitor: the same awards are worked out from the answers saved under their cookie and the live rules, and are never
 *    `paid`. The page shows them as what the round WOULD have earned.
 * Awards that do not apply (a rule switched off, a round that no longer pays, a second play) are simply not in the list.
 * Nothing here saves a point; points are still worked out after the reply (src/app/api/answers/route.js).
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { loadRules } from "./points.js";
import { earnedAwards } from "./pointsEarned.js";
import { recentBadges } from "./badges.js";
import { levelFor, readTotals, sortLevels } from "./playerLevel.js";

/** A stand-in id for a visitor: awards need a player to be made, and a visitor's are never saved. */
export const VISITOR_STAND_IN = "00000000-0000-4000-8000-000000000000";
/** Only these rules are shown for a round (the streak bonus is a dashboard matter). */
const ROUND_RULES = ["correct_answer", "finish_round", "perfect_round"];

const timeOf = (value) => { const t = Date.parse(value); return Number.isNaN(t) ? null : t; };

/**
 * The page's view of the awards: { items, total, paid, waiting }.
 * `items`: [{ rule, question (the question's key, for correct_answer), points, paid }]
 * `waiting`: some award owed is not in the ledger yet.
 */
export function summarize({ awards, ledger = new Map(), registered }) {
  const items = [];
  const counted = new Set(); // the ledger pays an award key once, so a question held twice in a quiz is counted once
  for (const a of awards) {
    if (!ROUND_RULES.includes(a.rule_key) || counted.has(a.award_key)) continue;
    counted.add(a.award_key);
    const row = registered ? ledger.get(a.award_key) : undefined;
    items.push({
      rule: a.rule_key,
      question: a.rule_key === "correct_answer" ? a.question : null,
      points: row ? row.points : a.points, // a paid award shows exactly what the ledger holds
      paid: !!row,
    });
  }
  const total = items.reduce((sum, i) => sum + i.points, 0);
  return { items, total, paid: items.filter((i) => i.paid).reduce((s, i) => s + i.points, 0), waiting: registered && items.some((i) => !i.paid) };
}

/**
 * Everything the page asks for. `playerId` (signed in) or `visitor` (the cookie id) names whose answers; with neither and
 * no `gameId` it still returns the signed-in player's level. Never throws: { ok: true, ... } or { error }.
 */
export async function roundEarnings(supabase, { playerId = null, visitor = null, gameId = null, now = Date.now() }) {
  try {
    const out = { ok: true, registered: !!playerId, player: playerId, items: [], total: 0, paid: 0, waiting: false, level: null, points: null, badges: [] };
    // The round's ledger rows are read BEFORE the level's total: points saved between the two reads then show up in the level
    // the page is told, so a level reached by this round is never missed.
    const round = await roundOf(supabase, { playerId, visitor, gameId, out, now });
    if (round.error) return round;
    if (playerId) {
      const levels = await supabase.from("game_levels").select("id,name,min_points");
      if (levels.error) return { error: levels.error.message };
      const ladder = sortLevels(levels.data);
      const read = await readTotals(supabase, [playerId]);
      if (read.error) return { error: read.error };
      const prof = await supabase.from("profiles").select("top_level").eq("id", playerId).maybeSingle();
      if (prof.error) return { error: prof.error.message };
      round.points = read.totals.get(playerId) ?? 0; // the player's whole total, so the page can tell whether THIS round took them over a level
      const earned = levelFor(read.totals.get(playerId), ladder);
      const held = ladder.find((l) => l.id === prof.data?.top_level) ?? null;
      const level = held && (!earned || held.min_points > earned.min_points) ? held : earned; // the highest level is never lost
      round.level = level ? { id: level.id, name: level.name, min_points: level.min_points } : null;
    }
    return round;
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

/** The round's awards for `roundEarnings`: `out` as it stands, with the awards added when there is a round to look at, or { error }. */
async function roundOf(supabase, { playerId, visitor, gameId, out, now }) {
  if (gameId === null || (!playerId && !visitor)) return out;
  const rules = await loadRules(supabase);
  if (rules.error) return { error: rules.error };
  const found = await supabase.from("games").select("id,type,status,payload,published_at").eq("id", gameId).maybeSingle();
  if (found.error) return { error: found.error.message };
  if (!found.data) return out;
  const mine = playerId ? { column: "player_id", value: playerId } : { column: "visitor", value: visitor };
  const answers = await supabase.from("game_answers").select("game_id,question,choice,created_at").eq("game_id", gameId).eq(mine.column, mine.value).order("id");
  if (answers.error) return { error: answers.error.message };
  if ((answers.data ?? []).length === 0) return out;
  const startedAt = timeOf(found.data.published_at);
  let published = [];
  if (startedAt !== null) {
    const list = await supabase.from("games").select("id,type,status,published_at,payload")
      .in("status", ["published", "retired"]).in("type", ["quiz", "satire"]).gte("published_at", new Date(startedAt).toISOString()).order("published_at").limit(1000);
    if (list.error) return { error: list.error.message };
    published = list.data ?? [];
  }
  const owed = earnedAwards({ playerId: playerId ?? VISITOR_STAND_IN, rules: rules.rules, answers: answers.data, games: [found.data], published, payGames: [gameId] });
  const ledger = new Map();
  if (playerId && owed.awards.length > 0) {
    const given = await supabase.from("point_events").select("award_key,points").eq("player_id", playerId).eq("game_id", gameId).in("rule_key", ROUND_RULES).limit(1000);
    if (given.error) return { error: given.error.message };
    for (const r of given.data ?? []) ledger.set(r.award_key, r);
  }
  const summary = summarize({ awards: owed.awards, ledger, registered: !!playerId });
  // Badges earned since the player's first answer to this round, to announce beside the points (PP-133). A failed read shows
  // none and never changes the points; the dashboard has them.
  let badges = [];
  if (playerId) {
    const since = Math.min(...answers.data.map((a) => timeOf(a.created_at)).filter((t) => t !== null));
    if (Number.isFinite(since)) {
      const got = await recentBadges(supabase, playerId, new Date(since).toISOString());
      if (got.error) console.error(`A round's new badges could not be read: ${got.error}`);
      else badges = got.badges;
    }
  }
  return { ...out, ...summary, badges };
}
