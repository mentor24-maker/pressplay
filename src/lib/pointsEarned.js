/**
 * PressPlay Today — what a player has earned from the games they answered (PP-107).
 *
 * ONE function, `earnedAwards`, works out everything a player is owed from the
 * saved answers, the games' right answers and the rules in `game_rules`. The
 * answer route calls it for one player after an answer is saved; the daily
 * catch-up (a later ticket) calls it for everyone. The rules are written once, here.
 *
 * What pays (docs/GAME_LAYER_PLAN.md):
 * - `correct_answer` for each right answer, `finish_round` once every question of a
 *   round is answered, `perfect_round` when all of them are right;
 * - `streak_week` on every seventh day in a row. A streak day is a Mountain-time day
 *   on which the player finished a round or locked a What Happens Next? pick.
 * - Only a current round pays: the answer was given while the game was the newest
 *   published one of its kind, or within 24 hours after a newer one was published.
 * - The first answer counts (the database keeps one per question), and every award
 *   has a fixed key, so working it out twice adds its points once.
 * - The day and the "was it current" test use the time the answer was SAVED, never
 *   the time of the award, so a late catch-up pays the same as a prompt one.
 * - A What Happens Next? pick whose result is recorded pays `correct_prediction` (src/lib/predictionPoints.js). Staff
 *   recording a result pays everyone who had picked; this pays a player whose picks only now joined their account.
 * - Editing a question gives it a new key, so an old answer no longer matches it;
 *   points already given stay.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { questionsOf } from "./gameAnswers.js";
import { loadRules, makeAward, saveAwards } from "./points.js";
import { isKnowYourCity, fullQuiz as fullKnowYourCity } from "./knowYourCity.js";
import { isDailyNewsQuiz, fullQuiz as fullDailyNews } from "./dailyNewsQuiz.js";
import { fullRound } from "./factFictionSatire.js";
import { todayMountain, outcomeOf } from "./whatHappensNext.js";
import { playerPredictionAwards } from "./predictionPoints.js";
import { raiseTopLevels } from "./playerLevel.js";
import { checkBadgesQuietly } from "./badges.js";

/** How long after a newer round is published the older one still pays. */
export const GRACE_MS = 24 * 3600 * 1000;
/** A streak pays on every Nth day in a row. */
export const STREAK_LENGTH = 7;
const PAGE = 1000;
const CHUNK = 100;

/** What kind of game this is, for "the newest one of its kind". Daily News Quiz and Know Your City are both type 'quiz'. */
export function kindOf(game) {
  if (!game) return null;
  if (game.type === "predict") return game.type;
  if (game.type === "satire") return fullRound(game) ? "satire" : null; // a row the public page would skip does not retire a round
  if (game.type !== "quiz") return null;
  // a quiz the public page would skip (no valid questions) does not retire a round
  if (isDailyNewsQuiz(game)) return fullDailyNews(game) ? "daily_news" : null;
  if (isKnowYourCity(game)) return fullKnowYourCity(game) ? "know_your_city" : null;
  return null;
}

const timeOf = (value) => { const t = Date.parse(value); return Number.isNaN(t) ? null : t; };
const dayOf = (ms) => todayMountain(ms);
const nextDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** Runs of days in a row from a list of "YYYY-MM-DD" days: each run is its days, oldest first. */
export function streakRunList(days) {
  const runs = [];
  for (const day of [...new Set(days)].sort()) {
    const last = runs[runs.length - 1];
    if (last && nextDay(last[last.length - 1]) === day) last.push(day); else runs.push([day]);
  }
  return runs;
}

/** Days in a row from a list of "YYYY-MM-DD" days: [{ day, length }] where length is how many in a row end on that day. */
export function streakRuns(days) {
  return streakRunList(days).flatMap((run) => run.map((day, i) => ({ day, length: i + 1 })));
}

/**
 * Everything the player is owed, as { awards, errors, runs } (`runs`: the days in a row, for the dashboard).
 *
 * - `rules`: from loadRules.
 * - `answers`: the player's saved rows { game_id, question, choice, created_at }.
 * - `games`: the games those answers were given to, as full rows (type, status, payload, published_at).
 * - `published`: every published game that could have replaced one of them (full rows: type, payload, published_at).
 * - `ledger`: the player's streak_week and finish_round rows already in the ledger, as { rule_key, day }. A day a round was
 *   finished stays a streak day even if staff later retire the game, and a streak already paid for is never paid again.
 * - `payGames`: the ids of the games to pay for (null = all). The streak always reads every game.
 */
export function earnedAwards({ playerId, rules, answers, games, published = [], ledger = [], payGames = null, today = todayMountain() }) {
  const awards = [];
  const errors = [];
  const add = (rule, fields) => {
    if (rules?.[rule] && rules[rule].enabled !== true) return; // a rule that is switched off pays nothing
    const made = makeAward(rules, { rule, playerId, ...fields });
    if (made.error) errors.push(made.error); else awards.push(made.award);
  };

  // kind -> every round of that kind that was ever published, with the window in which it kept older rounds from paying:
  // from 24 hours after it was published until staff retired it (never, while it is still published).
  // A round retired before `retired_at` was recorded has no window: nobody can tell when it came down, and a player must
  // never lose points to a guess, so it blocks nothing.
  const times = {};
  for (const row of published) {
    if (row.status && row.status !== "published" && row.status !== "retired") continue; // a draft never replaced anything
    const kind = kindOf(row);
    const t = timeOf(row.published_at);
    if (!kind || t === null) continue;
    const retiredAt = timeOf(row.payload?.retired_at);
    const until = row.status === "retired" ? (retiredAt ?? -Infinity) : Infinity;
    (times[kind] ||= []).push({ published: t, from: t + GRACE_MS, until });
  }

  const byGame = new Map();
  for (const a of answers ?? []) {
    if (!byGame.has(a.game_id)) byGame.set(a.game_id, []);
    byGame.get(a.game_id).push(a);
  }

  const streakDays = [];
  for (const game of games ?? []) {
    const kind = kindOf(game);
    // The streak counts a round whether or not the game is still published (staff retiring a game must not break a streak).
    // A published game pays, and so does a retired one that still has its published_at (retiring keeps it; unpublishing
    // clears it): the player answered it while it was live. A draft pays nothing.
    const mine = byGame.get(game.id) ?? [];
    if (kind === "predict") {
      // Every saved pick is a streak day, by its saved time: rewording the question later must not take the day away.
      for (const a of mine) { const t = timeOf(a.created_at); if (t !== null) streakDays.push(dayOf(t)); }
      continue;
    }
    const questions = questionsOf({ ...game, status: "published" }, today);
    if (!kind || questions.length === 0 || mine.length === 0) continue;
    const answerFor = new Map();
    for (const a of mine) if (!answerFor.has(a.question)) answerFor.set(a.question, a);

    // The round's own answers: the ones that match a question as it is written now.
    const picked = questions.map((q) => ({ q, a: answerFor.get(q.key) })).filter((x) => x.a && timeOf(x.a.created_at) !== null);
    const finished = picked.length === questions.length;
    const lastTime = finished ? Math.max(...picked.map((x) => timeOf(x.a.created_at))) : null;
    if (finished) streakDays.push(dayOf(lastTime));

    const pays = game.status === "published" || (game.status === "retired" && timeOf(game.published_at) !== null);
    if (!pays || (payGames && !payGames.includes(game.id))) continue;
    const publishedAt = timeOf(game.published_at);
    // Replaced for an answer saved at `ms` when a newer round was live (published at least 24 hours ago, not yet retired).
    const newer = publishedAt === null ? [] : (times[kind] ?? []).filter((x) => x.published > publishedAt);
    const isCurrent = (ms) => !newer.some((x) => ms >= x.from && ms < x.until);

    let right = 0;
    for (const { q, a } of picked) {
      const ms = timeOf(a.created_at);
      if (!isCurrent(ms)) continue;
      if (q.reveal && a.choice === q.reveal.answer) {
        right += 1;
        add("correct_answer", { awardKey: `correct:${game.id}:${q.key}:${playerId}`, day: dayOf(ms), gameId: game.id, question: q.key });
      }
    }
    if (finished && isCurrent(lastTime)) {
      const day = dayOf(lastTime);
      add("finish_round", { awardKey: `finish:${game.id}:${playerId}`, day, gameId: game.id });
      if (right === questions.length) add("perfect_round", { awardKey: `perfect:${game.id}:${playerId}`, day, gameId: game.id });
    }
  }

  // A day she finished a round that the ledger already records counts too, whatever has happened to the game since.
  for (const row of ledger ?? []) if (row.rule_key === "finish_round" && typeof row.day === "string") streakDays.push(row.day);
  const paidDays = (ledger ?? []).filter((row) => row.rule_key === "streak_week").map((row) => row.day);
  // Every run owes one bonus per seven days. Those already in the ledger are not paid again, wherever the run has since
  // moved to (more days joined at either end, a game retired).
  const runs = streakRunList(streakDays);
  for (const run of runs) {
    const owed = Math.floor(run.length / STREAK_LENGTH);
    // Each bonus owed belongs to one block of seven days. A bonus already in the ledger on a block's seventh day is that
    // block's; any other (paid when the run was shorter or shifted) covers the earliest block it could have come from.
    // The blocks left over are paid on their own seventh day, so a bonus is dated in the week it is earned.
    const blocks = Array.from({ length: owed }, (_, i) => ({ first: run[i * STREAK_LENGTH], last: run[(i + 1) * STREAK_LENGTH - 1], paid: false }));
    const loose = [];
    for (const day of paidDays.filter((d) => run.includes(d)).sort()) {
      const block = blocks.find((b) => b.last === day);
      if (block) block.paid = true; else loose.push(day);
    }
    for (const day of loose) {
      const block = blocks.find((b) => !b.paid && b.first <= day);
      if (block) block.paid = true;
    }
    for (const block of blocks) if (!block.paid) add("streak_week", { awardKey: `streak:${playerId}:${block.last}`, day: block.last });
  }
  // `runs` (the days in a row, oldest run first) is what the player dashboard's streak is read from (PP-128), so it can never
  // disagree with the bonus.
  return { awards, errors, runs };
}

/** Every row of a query, a page at a time. `build()` returns a fresh query each call. */
async function readAll(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { rows };
  }
}

/**
 * Works out and saves what a player has earned. `gameIds` are the games to pay for
 * (the one just answered, and any whose answers just joined the account); null pays
 * every game they have played. Never throws: returns { ok, added, errors } or { error }.
 * Safe to run again and again: an award already given is skipped.
 *
 * `{ tally: true }` (the daily catch-up, PP-109) also reads the award keys already given, saves only the new awards and
 * adds `byRule: { [rule]: { count, points } }` to the answer. `{ dryRun: true }` does the same but saves nothing, so
 * its `added` and `byRule` are what a real run would pay at that moment.
 */
export async function awardPlayer(supabase, playerId, gameIds = null, { dryRun = false, tally = false } = {}) {
  try {
    const loaded = await loadRules(supabase);
    if (loaded.error) return { error: loaded.error };
    const answers = await readAll(() => supabase.from("game_answers").select("game_id,question,choice,created_at").eq("player_id", playerId).order("id"));
    if (answers.error) return { error: answers.error };
    const ids = [...new Set(answers.rows.map((a) => a.game_id))];
    if (ids.length === 0) return { ok: true, added: 0, errors: [] };

    const games = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data, error } = await supabase.from("games").select("id,type,status,payload,published_at").in("id", ids.slice(i, i + CHUNK));
      if (error) return { error: error.message };
      games.push(...(data ?? []));
    }
    const earliest = Math.min(...games.map((g) => timeOf(g.published_at)).filter((t) => t !== null));
    let published = [];
    if (Number.isFinite(earliest)) {
      const list = await readAll(() => supabase.from("games")
        .select("id,type,status,published_at,payload")
        .in("status", ["published", "retired"]).in("type", ["quiz", "satire"]).gte("published_at", new Date(earliest).toISOString()).order("published_at"));
      if (list.error) return { error: list.error };
      published = list.rows;
    }

    const events = await readAll(() => supabase.from("point_events").select("rule_key,day").eq("player_id", playerId).in("rule_key", ["finish_round", "streak_week"]).order("id"));
    if (events.error) return { error: events.error };

    const { awards, errors, runs } = earnedAwards({ playerId, rules: loaded.rules, answers: answers.rows, games, published, ledger: events.rows, payGames: gameIds });

    // A prediction whose result is already recorded pays too (a visitor's pick that has just joined the account).
    const paysPrediction = (g) => g.type === "predict" && outcomeOf(g) !== null
      && (g.status === "published" || (g.status === "retired" && timeOf(g.published_at) !== null));
    const decided = games.filter((g) => paysPrediction(g) && (!gameIds || gameIds.includes(g.id)));
    const used = new Map(decided.map((g) => [g.id, outcomeOf(g)])); // the result each decided game was paid for
    const owedFor = async (list) => {
      const given = await readAll(() => supabase.from("point_events").select("game_id,points").eq("player_id", playerId).eq("rule_key", "correct_prediction").in("game_id", list.map((g) => g.id)).order("id"));
      if (given.error) return { error: given.error };
      return playerPredictionAwards({ playerId, games: list, picks: answers.rows, ledger: given.rows, rules: loaded.rules, day: dayOf(Date.now()) });
    };
    if (decided.length > 0) {
      const owed = await owedFor(decided);
      if (owed.error) return { error: owed.error };
      awards.push(...owed.awards);
      errors.push(...owed.errors);
    }
    let byRule;
    if (dryRun || tally) {
      const given = await readAll(() => supabase.from("point_events").select("award_key").eq("player_id", playerId).order("id"));
      if (given.error) return { error: given.error };
      const have = new Set(given.rows.map((r) => r.award_key));
      const fresh = awards.filter((a) => !have.has(a.award_key));
      awards.length = 0;
      awards.push(...fresh);
      byRule = {};
      for (const a of awards) {
        const t = (byRule[a.rule_key] ||= { count: 0, points: 0 });
        t.count += 1; t.points += a.points;
      }
      if (dryRun) {
        // What the badge check would give, counting the awards a real run would add first. Nothing is written.
        const would = await checkBadgesQuietly(supabase, playerId, { streakRuns: runs, pending: awards, dryRun: true });
        return { ok: true, added: awards.length, errors, byRule, badges: would.given?.length ?? 0, ...(would.error ? { badgeFailed: true } : {}) };
      }
    }
    // A player's highest level is kept once their total has reached it (PP-128). It is checked on every run, not only when
    // this one added points, and also when saving fails part way: points saved before the failure (or by an earlier run
    // that failed, which this run then skips) must still raise the level, since a later correction could lower the total.
    // A failure here never undoes the points: the dashboard shows the higher of the saved level and the earned one.
    const raiseLevel = async () => {
      const raised = await raiseTopLevels(supabase, [playerId]);
      if (raised.error) console.error(`A player's highest level was not saved: ${raised.error}`);
    };
    const stop = async (result) => { await raiseLevel(); return result; };
    let added = 0;
    for (let i = 0; i < awards.length; i += 500) {
      const saved = await saveAwards(supabase, awards.slice(i, i + 500));
      if (saved.error) return stop({ error: saved.error });
      added += saved.added;
    }
    // Staff may correct a result while this runs: read the results again and settle once more for any that changed, so
    // a player never keeps points for the old option (the last result recorded always ends up the one paid).
    for (let again = 0; again < 3 && used.size > 0; again += 1) {
      const latest = await supabase.from("games").select("id,type,status,payload,published_at").in("id", [...used.keys()]);
      if (latest.error) return stop({ error: `points were saved, but the results could not be read again to check them: ${latest.error.message}` });
      const changed = (latest.data ?? []).filter((g) => paysPrediction(g) && outcomeOf(g) !== used.get(g.id));
      if (changed.length === 0) break;
      for (const g of changed) used.set(g.id, outcomeOf(g));
      const more = await owedFor(changed);
      if (more.error) return stop({ error: more.error });
      errors.push(...more.errors);
      for (let i = 0; i < more.awards.length; i += 500) {
        const saved = await saveAwards(supabase, more.awards.slice(i, i + 500));
        if (saved.error) return stop({ error: saved.error });
        added += saved.added;
      }
    }
    await raiseLevel();
    // Badges are checked once the points are saved. A failed check is logged and never touches the answer or the points: the
    // daily catch-up gives the badge (PP-133).
    const badged = await checkBadgesQuietly(supabase, playerId, { streakRuns: runs });
    return { ok: true, added, errors, ...(byRule ? { byRule, badges: badged.given?.length ?? 0, ...(badged.error ? { badgeFailed: true } : {}) } : {}) };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}
