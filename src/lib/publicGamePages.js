/**
 * What each public game page plays right now (PP-71), for the admin dashboard.
 *
 * One line per playable game in GAMES. Each line is read with the very
 * function its public page calls, so the dashboard and the site cannot
 * disagree. A read that throws becomes an `error` on its own line only.
 */
import { GAMES } from "./games.js";
import { latestDailyNewsQuiz } from "./dailyNewsQuiz.js";
import { latestKnowYourCity } from "./knowYourCity.js";
import { latestFactFictionSatire } from "./factFictionSatire.js";
import { listPredictions, todayMountain } from "./whatHappensNext.js";

/** Per game: how to read it, the game type its drafts have, and what its page says when empty. */
const READERS = {
  "daily-news-quiz": { type: "quiz", empty: "No quiz is ready yet", read: (db) => latestDailyNewsQuiz(db).then(one) },
  "know-your-city": { type: "quiz", empty: "No quiz is ready yet", read: (db) => latestKnowYourCity(db).then(one) },
  "fact-fiction-satire": { type: "satire", empty: "No round is ready yet", read: (db) => latestFactFictionSatire(db).then(one) },
  "what-happens-next": {
    type: "predict",
    empty: "No question is ready yet",
    read: async (db) => {
      const list = await listPredictions(db, todayMountain());
      return list.length ? { id: list[0].id, title: list[0].question, publishedAt: list[0].publishedAt, count: list.length } : null;
    },
  },
};

function one(game) {
  return game ? { id: game.id, title: game.title, publishedAt: game.publishedAt, count: 1 } : null;
}

/**
 * One line per playable game, in GAMES order:
 * { slug, name, href, draftsHref, empty, playing: { id, title, publishedAt, count } | null, error? }
 * Never throws.
 */
export async function publicGamePages(supabase) {
  const games = GAMES.filter((g) => g.href && READERS[g.slug]);
  return Promise.all(games.map(async (g) => {
    const r = READERS[g.slug];
    const line = {
      slug: g.slug,
      name: g.title,
      href: g.href,
      draftsHref: `/admin/games?type=${r.type}&status=draft`,
      empty: r.empty,
      playing: null,
    };
    try {
      line.playing = await r.read(supabase);
    } catch (err) {
      line.error = err?.message || String(err);
      if (err?.code) line.errorCode = err.code;
    }
    return line;
  }));
}
