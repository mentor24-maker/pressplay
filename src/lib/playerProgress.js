/**
 * PressPlay Today — what the player dashboard shows (PP-128).
 *
 * `loadProgress` reads ONE player's numbers on the server (the points tables are private, so only the server's key can),
 * for the id of whoever is signed in and nobody else. Everything it works out lives in plain functions below, so a test
 * can check each rule without a database:
 * - the total is the sum of every row in `point_events`, negative ones too, read a page at a time;
 * - the level is the higher of the saved one (`profiles.top_level`) and the one the total earns (playerLevel.js);
 * - the streak uses the SAME days `earnedAwards` uses for the streak bonus (pointsEarned.js), so the two never disagree.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { questionKey } from "./questionKey.js";
import { earnedAwards, kindOf } from "./pointsEarned.js";
import { loadRules, RULE_KEYS } from "./points.js";
import { badgeProgress, gameAddress } from "./badges.js";
import { levelProgress, levelFor, saveTopLevel, sortLevels } from "./playerLevel.js";
import { isKnowYourCity, fullQuiz as fullKnowYourCity } from "./knowYourCity.js";
import { isDailyNewsQuiz, fullQuiz as fullDailyNews } from "./dailyNewsQuiz.js";
import { fullRound, CHOICES } from "./factFictionSatire.js";
import { publicPrediction, outcomeOf, todayMountain } from "./whatHappensNext.js";

const PAGE = 1000;
const CHUNK = 100;
// How many of each type's newest published games each game's own page reads (RECENT in dailyNewsQuiz.js, knowYourCity.js,
// factFictionSatire.js and whatHappensNext.js), so the dashboard looks at exactly the games the pages do.
const READ_PER_TYPE = [["quiz", 30], ["satire", 30], ["predict", 40]];
export const RECENT_ANSWERS = 5;
export const WAITING_SHOWN = 10;
export const ANSWERS_PER_PAGE = 20;
export const AWARDS_SHOWN = 200;

/** The games, in the order the dashboard lists them, with the page each lives on. */
export const GAME_KINDS = Object.freeze([
  { kind: "daily_news", label: "Daily News Quiz", path: "/daily-news-quiz" },
  { kind: "know_your_city", label: "Know Your City", path: "/know-your-city" },
  { kind: "satire", label: "Fact, Fiction, or Satire", path: "/fact-fiction-satire" },
  { kind: "predict", label: "What Happens Next?", path: "/what-happens-next" },
]);
const LABELS = Object.fromEntries(GAME_KINDS.map((g) => [g.kind, g.label]));

const dayBefore = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/**
 * The player's streak from their streak days ("YYYY-MM-DD", Mountain time, repeats allowed): { current, longest }.
 * A streak is alive while it reaches today or yesterday (today's round is still to play); a whole missed day makes it 0.
 * `playedToday` is true when the streak's last day is today itself (so "play today to keep it going" is only said otherwise).
 */
export function streakSummary(runs, today) {
  const list = Array.isArray(runs) ? runs : [];
  const longest = list.reduce((max, run) => Math.max(max, run.length), 0);
  const last = list[list.length - 1];
  const alive = last && last.length > 0 && last[last.length - 1] >= dayBefore(today);
  return { current: alive ? last.length : 0, longest, playedToday: !!alive && last[last.length - 1] >= today };
}

/**
 * A game's questions as the dashboard needs them: [{ key, text, options, answer }] where `answer` is the right option's
 * index, or null while not known (a prediction before its result). The key is the one a saved answer carries.
 * `source` and `url` are the story it came from ("" when it has none).
 */
export function questionList(game, today = todayMountain()) {
  if (!game) return [];
  const round = fullRound(game);
  if (round) return round.headlines.map((h) => ({ key: questionKey(h.headline, CHOICES), text: h.headline, options: [...CHOICES], answer: CHOICES.indexOf(h.answer), source: h.source, url: h.url }));
  const prediction = publicPrediction(game, today);
  if (prediction) return [{ key: questionKey(prediction.question, prediction.options), text: prediction.question, options: prediction.options, answer: prediction.outcome, source: prediction.source, url: prediction.url }];
  const quiz = isKnowYourCity(game) ? fullKnowYourCity(game) : isDailyNewsQuiz(game) ? fullDailyNews(game) : null;
  return quiz ? quiz.questions.map((q) => ({ key: questionKey(q.question, q.options), text: q.question, options: q.options, answer: q.answer, source: q.source, url: q.url })) : [];
}

/** Which dashboard game a games row belongs to ("daily_news", "know_your_city", "satire", "predict"), or null. */
const gameKind = (game) => (game?.type === "predict" ? (publicPrediction(game, "0000-00-00") ? "predict" : null) : kindOf(game));

/**
 * Today's games, each marked: "played" (the player has answered every question of the round the page shows now),
 * "todo", or "none" (nothing is published to play). For What Happens Next? the questions still open count.
 * - `games`: published games, full rows, newest first.
 * - `answers`: the player's saved answers { game_id, question, choice, created_at }.
 */
export function todaysGames({ games, answers, today }) {
  const answered = new Set((answers ?? []).map((a) => `${a.game_id}:${a.question}`));
  const done = (game, questions) => questions.length > 0 && questions.every((q) => answered.has(`${game.id}:${q.key}`));
  return GAME_KINDS.map(({ kind, label, path }) => {
    if (kind === "predict") {
      const open = (games ?? []).filter((g) => gameKind(g) === "predict" && publicPrediction(g, today)?.open);
      const state = open.length === 0 ? "none" : open.every((g) => done(g, questionList(g, today))) ? "played" : "todo";
      return { kind, label, path, state };
    }
    const game = (games ?? []).find((g) => gameKind(g) === kind); // the page shows the newest valid one
    if (!game) return { kind, label, path, state: "none" };
    return { kind, label, path, state: done(game, questionList(game, today)) ? "played" : "todo" };
  });
}

/**
 * The player's predictions with no result yet, newest pick first: [{ gameId, question, pick, answerDate }].
 * Only a pick made on the question as written now counts (an edited question starts fresh), as everywhere else.
 */
export function waitingPredictions({ games, answers, today }) {
  const out = [];
  const byId = new Map((games ?? []).map((g) => [g.id, g]));
  const seen = new Set();
  for (const a of [...(answers ?? [])].sort(newestFirst)) {
    const game = byId.get(a.game_id);
    if (!game || game.type !== "predict" || seen.has(game.id) || outcomeOf(game) !== null) continue;
    if (game.status !== "published") continue; // staff cannot record a result on a retired game or a draft, so it would wait forever
    const q = questionList(game, today)[0];
    if (!q || q.key !== a.question) continue;
    seen.add(game.id);
    out.push({ gameId: game.id, question: q.text, pick: q.options[a.choice] ?? "", answerDate: typeof game.payload?.answer_date === "string" ? game.payload.answer_date : "" });
  }
  return out;
}

function newestFirst(a, b) {
  const x = Date.parse(b.created_at) - Date.parse(a.created_at);
  return Number.isNaN(x) || x === 0 ? (b.id ?? 0) - (a.id ?? 0) : x;
}

/**
 * The last few answers, newest first: [{ game, question, choice, result }] where `result` is "right", "wrong", "waiting"
 * (a prediction with no result yet), "closed" (one retired before it had a result) or null when the question has since been edited and can no longer be marked.
 */
export function recentAnswers({ games, answers, today, limit = RECENT_ANSWERS }) {
  const byId = new Map((games ?? []).map((g) => [g.id, g]));
  const out = [];
  for (const a of [...(answers ?? [])].sort(newestFirst)) {
    if (out.length >= limit) break;
    const game = byId.get(a.game_id);
    if (!game) continue;
    const kind = gameKind(game);
    const q = questionList(game, today).find((x) => x.key === a.question);
    const label = LABELS[kind] ?? "A game";
    if (!q) { out.push({ game: label, question: "A question that has since been rewritten", choice: "", result: null }); continue; }
    const result = q.answer === null ? (game.status === "published" ? "waiting" : "closed") : q.answer === a.choice ? "right" : "wrong";
    out.push({ game: label, question: q.text, choice: q.options[a.choice] ?? "", result });
  }
  return out;
}

/** Every row of a query, a page at a time (the database returns at most 1,000 at once). `build()` returns a fresh query each call. */
async function readAll(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { error: error.message || "a read failed" };
    // An empty-bodied reply (a 404, say) comes back as no data and no error: that is a failed read, not an empty list.
    if (!Array.isArray(data)) return { error: "a read failed" };
    rows.push(...data);
    if (data.length < PAGE) return { rows };
  }
}

/**
 * The newest published games, each type read on its own with the limit its game page uses (one mixed list of the newest
 * 40 would let many newer games of one kind hide a live game of another). Returns { data } or { error }.
 */
async function readCurrentGames(supabase) {
  const lists = await Promise.all(READ_PER_TYPE.map(([type, limit]) =>
    supabase.from("games").select("id,type,status,payload,published_at").eq("type", type).eq("status", "published")
      .order("published_at", { ascending: false }).limit(limit)));
  const failed = lists.find((l) => l.error);
  if (failed) return { error: failed.error };
  return { data: lists.flatMap((l) => l.data ?? []) };
}

/**
 * Everything the dashboard shows for one player, or { error } (a failed read is never turned into zeros), or
 * { noProfile: true } for an account with no player profile (staff). Returns { progress } on success:
 * { name, total, level: levelProgress(...), streak: { current, longest }, today, waiting, waitingCount, recent, hasAnswers }.
 * Never throws.
 */
export async function loadProgress(supabase, playerId, { today = todayMountain() } = {}) {
  try {
    const profile = await supabase.from("profiles").select("id,display_name,top_level").eq("id", playerId).maybeSingle();
    if (profile.error) return { error: profile.error.message };
    if (!profile.data) return { noProfile: true };

    const [ledger, answers, levels, loaded, current] = await Promise.all([
      readAll(() => supabase.from("point_events").select("rule_key,points,day,game_id,question,award_key").eq("player_id", playerId).order("id")),
      readAll(() => supabase.from("game_answers").select("id,game_id,question,choice,created_at").eq("player_id", playerId).order("id")),
      supabase.from("game_levels").select("id,name,min_points"),
      loadRules(supabase),
      readCurrentGames(supabase),
    ]);
    if (ledger.error) return { error: ledger.error };
    if (answers.error) return { error: answers.error };
    if (levels.error) return { error: levels.error.message };
    if (loaded.error) return { error: loaded.error };
    if (current.error) return { error: current.error.message || String(current.error) };

    const total = ledger.rows.reduce((sum, r) => sum + r.points, 0);

    // The games the player answered (any status: a retired one still earned its points) and the newest published ones.
    const ids = [...new Set(answers.rows.map((a) => a.game_id))];
    const answered = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data, error } = await supabase.from("games").select("id,type,status,payload,published_at").in("id", ids.slice(i, i + CHUNK));
      if (error) return { error: error.message };
      answered.push(...(data ?? []));
    }
    const known = new Map([...answered, ...(current.data ?? [])].map((g) => [g.id, g]));
    const allGames = [...known.values()];

    // The streak: the very days the streak bonus counts. `payGames: []` pays nothing; only the days are wanted.
    const earned = earnedAwards({
      playerId, rules: loaded.rules, answers: answers.rows, games: answered,
      ledger: ledger.rows.filter((r) => r.rule_key === "finish_round" || r.rule_key === "streak_week"),
      payGames: [], today,
    });

    const saved = profile.data.top_level ?? null;
    const progress = levelProgress(total, levels.data, saved);
    // A level reached is kept (only ever raised): if the total has earned a higher one than is saved, save it now.
    const earnedLevel = levelFor(total, levels.data);
    if (progress && earnedLevel && progress.level.id === earnedLevel.id && saved !== earnedLevel.id) {
      const raised = await saveTopLevel(supabase, playerId, earnedLevel, levels.data);
      if (raised.error) console.error(`A player's highest level was not saved: ${raised.error.message}`);
    }

    // Badges (PP-133). A failed read here must not take the dashboard down: the page says the badges could not be read.
    let badges;
    try {
      const [defs, held] = await Promise.all([
        supabase.from("game_badges").select("key,name,description,picture,measure,target,game,status"),
        supabase.from("player_badges").select("badge_key,earned_at").eq("player_id", playerId),
      ]);
      if (defs.error || held.error) throw new Error((defs.error || held.error).message || "a read failed");
      const addresses = new Map(allGames.map((g) => [g.id, gameAddress(g)]));
      badges = badgeProgress({
        badges: defs.data ?? [], held: held.data ?? [], events: ledger.rows,
        streakLongest: streakSummary(earned.runs, today).longest, addressOf: (id) => addresses.get(id) ?? null,
      });
    } catch (e) {
      console.error(`The dashboard's badges could not be read: ${e?.message || e}`);
      badges = { error: true, earned: [], toGo: [] };
    }

    const waiting = waitingPredictions({ games: allGames, answers: answers.rows, today });
    return {
      progress: {
        name: profile.data.display_name || "",
        total,
        level: progress,
        streak: streakSummary(earned.runs, today),
        today: todaysGames({ games: current.data ?? [], answers: answers.rows, today }),
        waiting: waiting.slice(0, WAITING_SHOWN),
        waitingCount: waiting.length,
        recent: recentAnswers({ games: allGames, answers: answers.rows, today }),
        hasAnswers: answers.rows.length > 0,
        badges,
      },
    };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

// ---- The points and answers pages, and How Points Work (PP-129) ----

const DELETED_GAME = "A game that has since been deleted";

/** Which game an award is filed under: the game's name, or a plain label when no game row is left to name. */
function awardGame(event, game) {
  if (game) return LABELS[gameKind(game)] ?? "A game";
  if (event.game_id != null) return DELETED_GAME;
  // Staff record every What Happens Next? result, so a win carries a staff id too: it is still a game's award.
  if (event.rule_key === "correct_prediction") return DELETED_GAME;
  if (event.rule_key === "streak_week") return "Streak bonuses";
  if (event.staff_id) return "Staff corrections";
  return DELETED_GAME; // a game's awards lose their game when it is deleted
}

/**
 * The points page's numbers from one player's ledger rows (negative ones too):
 * { total, byRule, byGame, days, count, shown }. `byRule` and `byGame` are [{ label, points, count }] and each adds up to
 * `total`; `days` is the newest `AWARDS_SHOWN` awards by day, newest first: [{ day, points, awards: [{ id, rule, game, points, reason }] }],
 * where a day's `points` counts every award of that day, shown or not.
 * - `events`: { id, rule_key, points, game_id, day, reason, staff_id }.  - `rules`: loadRules(...).rules.
 */
export function pointsBreakdown({ events, games, rules }) {
  const byId = new Map((games ?? []).map((g) => [g.id, g]));
  const rows = (events ?? []).map((e) => ({
    id: e.id ?? 0, day: e.day, points: e.points,
    rule: rules?.[e.rule_key]?.label ?? e.rule_key, ruleKey: e.rule_key,
    game: awardGame(e, byId.get(e.game_id)), reason: typeof e.reason === "string" ? e.reason : "",
  }));
  const add = (map, label, points) => { const x = map.get(label) ?? { label, points: 0, count: 0 }; x.points += points; x.count += points < 0 ? -1 : 1; map.set(label, x); }; // a take-back (negative points) cancels one award; it is not one
  const rule = new Map(), game = new Map(), dayTotal = new Map();
  for (const r of rows) { add(rule, r.rule, r.points); add(game, r.game, r.points); dayTotal.set(r.day, (dayTotal.get(r.day) ?? 0) + r.points); }
  const order = (list, first) => [...list.values()].sort((a, b) => {
    const x = first.indexOf(a.label), y = first.indexOf(b.label);
    return x === y ? (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) : x === -1 ? 1 : y === -1 ? -1 : x - y;
  });
  const shown = rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.id - a.id)).slice(0, AWARDS_SHOWN);
  const days = [];
  for (const r of shown) {
    if (days.length === 0 || days[days.length - 1].day !== r.day) days.push({ day: r.day, points: dayTotal.get(r.day), awards: [] });
    days[days.length - 1].awards.push({ id: r.id, rule: r.rule, game: r.game, points: r.points, reason: r.reason });
  }
  return {
    total: rows.reduce((sum, r) => sum + r.points, 0),
    byRule: order(rule, RULE_KEYS.map((k) => rules?.[k]?.label)),
    byGame: order(game, GAME_KINDS.map((g) => g.label)),
    days, count: rows.length, shown: shown.length,
  };
}

/**
 * The answers page's rows, one per saved answer, in the order given. Each has the player's own answer and, only because they
 * have answered it, the right one. A prediction with no result yet has no right answer (`right` is null).
 * `result` is "right", "wrong", "waiting", "closed", or null when the question was rewritten or its game deleted
 * (`state` then says which: "changed" or "gone"; otherwise "ok").
 */
export function answerRows({ answers, games, today = todayMountain() }) {
  const byId = new Map((games ?? []).map((g) => [g.id, g]));
  return (answers ?? []).map((a) => {
    const when = Number.isNaN(Date.parse(a.created_at)) ? "" : todayMountain(Date.parse(a.created_at));
    const base = { id: a.id, when, game: DELETED_GAME, question: "", choice: "", right: null, result: null, source: "", url: "", state: "gone" };
    const game = byId.get(a.game_id);
    if (!game) return base;
    const kind = gameKind(game);
    const label = LABELS[kind] ?? "A game";
    const q = questionList(game, today).find((x) => x.key === a.question);
    if (!q) return { ...base, game: label, state: "changed" };
    const result = q.answer === null ? (game.status === "published" ? "waiting" : "closed") : q.answer === a.choice ? "right" : "wrong";
    return {
      ...base, game: label, state: "ok", question: q.text, choice: q.options[a.choice] ?? "", result,
      right: q.answer === null ? null : q.options[q.answer] ?? null, source: q.source, url: q.url,
    };
  });
}

/** A read's error as text that is never empty (a reply with no body has an empty message, and "" reads as no error). */
const errorText = (error, fallback) => (error && typeof error.message === "string" && error.message) || fallback;

/** The games with these ids, any status, a few at a time. Returns { games } or { error }. */
async function readGames(supabase, ids) {
  const games = [];
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await supabase.from("games").select("id,type,status,payload,published_at").in("id", unique.slice(i, i + CHUNK));
    if (error) return { error: errorText(error, "the games could not be read") };
    if (!Array.isArray(data)) return { error: "the games could not be read" };
    games.push(...data);
  }
  return { games };
}

/** The player's points page: { points } (see pointsBreakdown), { noProfile: true } or { error }. Never throws. */
export async function loadPoints(supabase, playerId) {
  try {
    const profile = await supabase.from("profiles").select("id").eq("id", playerId).maybeSingle();
    if (profile.error) return { error: errorText(profile.error, "the profile could not be read") };
    if (!profile.data) return { noProfile: true };
    const [ledger, loaded] = await Promise.all([
      readAll(() => supabase.from("point_events").select("id,rule_key,points,game_id,day,reason,staff_id").eq("player_id", playerId).order("id")),
      loadRules(supabase),
    ]);
    if (ledger.error) return { error: ledger.error || "the points could not be read" };
    if (loaded.error) return { error: loaded.error || "the rules could not be read" };
    const read = await readGames(supabase, ledger.rows.map((r) => r.game_id).filter((id) => id != null));
    if (read.error) return { error: read.error };
    return { points: pointsBreakdown({ events: ledger.rows, games: read.games, rules: loaded.rules }) };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

/** One page of the player's answers, newest first: { answers: { rows, page, pages, total } }, { noProfile: true } or { error }. Never throws. */
export async function loadAnswers(supabase, playerId, page = 1, { today = todayMountain() } = {}) {
  try {
    const at = Number.isSafeInteger(page) && page >= 1 ? page : 1;
    const profile = await supabase.from("profiles").select("id").eq("id", playerId).maybeSingle();
    if (profile.error) return { error: errorText(profile.error, "the profile could not be read") };
    if (!profile.data) return { noProfile: true };
    const from = (at - 1) * ANSWERS_PER_PAGE;
    const { data, error, count } = await supabase.from("game_answers")
      .select("id,game_id,question,choice,created_at", { count: "exact" })
      .eq("player_id", playerId).order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(from, from + ANSWERS_PER_PAGE - 1);
    if (error && error.code === "PGRST103") {
      // A start point past the last row is an error (416) from the database's web layer, not an empty list: read the real total.
      const all = await supabase.from("game_answers").select("id", { count: "exact", head: true }).eq("player_id", playerId);
      if (all.error) return { error: errorText(all.error, "the answers could not be counted") };
      if (!Number.isInteger(all.count)) return { error: "the answers could not be counted" };
      const pages = Math.max(1, Math.ceil(all.count / ANSWERS_PER_PAGE));
      return { answers: { rows: [], page: at, pages, total: all.count, past: true } };
    }
    if (error) return { error: errorText(error, "the answers could not be read") };
    if (!Array.isArray(data) || !Number.isInteger(count)) return { error: "the answers could not be read" };
    const total = count;
    const read = await readGames(supabase, data.map((a) => a.game_id));
    if (read.error) return { error: read.error };
    return { answers: { rows: answerRows({ answers: data, games: read.games, today }), page: at, pages: Math.max(1, Math.ceil(total / ANSWERS_PER_PAGE)), total } };
  } catch (e) {
    return { error: e?.message || String(e) || "the answers could not be read" };
  }
}

const RULE_TEXT = {
  correct_answer: "Every question you get right.",
  finish_round: "Answering every question in a round.",
  perfect_round: "Getting every question in a round right.",
  correct_prediction: "A What Happens Next? pick that matches the result once it is in.",
  streak_week: "Seven days in a row, each with a finished round or a What Happens Next? pick. Answering only part of a round does not count the day. It pays again on every seventh day of a streak.",
};

/** The ways to earn points for How Points Work: the switched-on rules, in the usual order, each { key, label, points, text }. */
export function earnableRules(rules) {
  const keys = Object.keys(rules ?? {});
  const ordered = [...RULE_KEYS.filter((k) => keys.includes(k)), ...keys.filter((k) => !RULE_KEYS.includes(k)).sort()];
  return ordered
    .filter((k) => rules[k].enabled === true && Number.isSafeInteger(rules[k].points))
    .map((k) => ({ key: k, label: rules[k].label, points: rules[k].points, text: RULE_TEXT[k] ?? "" }));
}

/** What How Points Work shows, read fresh: { rules, levels, levelsError? } or { error } when the rules cannot be read (no built-in numbers). Never throws. */
export async function loadRuleSheet(supabase) {
  try {
    const [loaded, levels] = await Promise.all([loadRules(supabase), supabase.from("game_levels").select("id,name,min_points")]);
    if (loaded.error) return { error: loaded.error };
    return { rules: earnableRules(loaded.rules), levels: levels.error ? [] : sortLevels(levels.data), ...(levels.error ? { levelsError: true } : {}) };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}
