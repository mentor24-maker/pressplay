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
import { loadRules } from "./points.js";
import { levelProgress, levelFor, saveTopLevel } from "./playerLevel.js";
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
 */
export function questionList(game, today = todayMountain()) {
  if (!game) return [];
  const round = fullRound(game);
  if (round) return round.headlines.map((h) => ({ key: questionKey(h.headline, CHOICES), text: h.headline, options: [...CHOICES], answer: CHOICES.indexOf(h.answer) }));
  const prediction = publicPrediction(game, today);
  if (prediction) return [{ key: questionKey(prediction.question, prediction.options), text: prediction.question, options: prediction.options, answer: prediction.outcome }];
  const quiz = isKnowYourCity(game) ? fullKnowYourCity(game) : isDailyNewsQuiz(game) ? fullDailyNews(game) : null;
  return quiz ? quiz.questions.map((q) => ({ key: questionKey(q.question, q.options), text: q.question, options: q.options, answer: q.answer })) : [];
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
    if (error) return { error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { rows };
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
      readAll(() => supabase.from("point_events").select("rule_key,points,day").eq("player_id", playerId).order("id")),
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
      },
    };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}
