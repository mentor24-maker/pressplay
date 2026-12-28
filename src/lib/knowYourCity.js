/**
 * PressPlay Today — the Know Your City page's data and its approval step (PP-37).
 *
 * The drafter (src/lib/localQuiz.js) saves a quiz as a DRAFT in `games`; nothing
 * publishes from a draft. Publishing is the admin Games manager's one path
 * (src/lib/adminGames.js, PP-48); this module only has:
 * - latestKnowYourCity: the public page reads the newest published one.
 *
 * Know Your City is the local quiz without a `format` (the headline game and
 * Guess the Neighborhood are also type 'quiz', with one). Plain module, no
 * `@/` imports, so `node --test` can load it.
 */
export const PAGE_PATH = "/know-your-city";
const RECENT = 30;

/** True for a games row that is a Know Your City quiz. */
export function isKnowYourCity(game) {
  return !!game && game.type === "quiz" && game.payload?.local === true && !game.payload?.format
    && Array.isArray(game.payload?.questions) && game.payload.questions.length > 0;
}

/**
 * A quiz with its right answers, for the server and the admin preview only
 * (PP-105). The public page never gets this: it gets publicQuiz below.
 */
export function fullQuiz(game) {
  if (!isKnowYourCity(game)) return null;
  const questions = game.payload.questions
    .filter((q) => q && typeof q.question === "string" && Array.isArray(q.options) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)
    .map((q) => ({
      question: q.question,
      options: q.options.map(String),
      answer: q.answer,
      explanation: typeof q.explanation === "string" ? q.explanation : "",
      source: typeof q.source === "string" ? q.source : "",
      url: typeof q.url === "string" && /^https?:\/\//i.test(q.url) ? q.url : "",
    }));
  if (!questions.length) return null;
  return { id: game.id, title: typeof game.payload.title === "string" ? game.payload.title : "Know Your City", questions, publishedAt: game.published_at || null };
}

/** What the browser gets before a question is answered: the questions and options, and nothing that gives an answer away (PP-105). */
export function publicQuiz(game) {
  const full = fullQuiz(game);
  return full && { ...full, questions: full.questions.map(({ question, options }) => ({ question, options })) };
}

async function recentQuizzes(supabase, status, orderBy) {
  const { data, error } = await supabase.from("games")
    .select("id,type,status,payload,created_at,published_at")
    .eq("type", "quiz")
    .eq("status", status)
    .order(orderBy, { ascending: false })
    .limit(RECENT);
  if (error) throw new Error(error.message);
  return (data || []).filter(isKnowYourCity);
}

/** The newest published Know Your City quiz as the page shows it, or null. */
export async function latestKnowYourCity(supabase) {
  const rows = await recentQuizzes(supabase, "published", "published_at");
  return rows.length ? publicQuiz(rows[0]) : null; // the page sends the browser no answers; /api/answers sends each one after it is played
}
