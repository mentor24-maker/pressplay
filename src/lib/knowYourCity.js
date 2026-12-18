/**
 * PressPlay Today — the Know Your City page's data and its approval step (PP-37).
 *
 * The drafter (src/lib/localQuiz.js) saves a quiz as a DRAFT in `games`; nothing
 * publishes from a draft. Two things happen here:
 * - approveKnowYourCity: an editor, on /admin, turns one draft into 'published'
 *   (guarded on the row still being a draft, then read back);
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

/** Only what the page needs from a quiz, so nothing else in the payload reaches the browser. */
export function publicQuiz(game) {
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
  return rows.length ? publicQuiz(rows[0]) : null;
}

/** Drafts waiting for an editor, newest first. */
export async function draftKnowYourCity(supabase) {
  return recentQuizzes(supabase, "draft", "id");
}

/**
 * Publish one draft. Returns { ok: true } or { ok: false, error }.
 * `approvedBy` is the approver's user id, stored in games.approved_by; no approver, no approval.
 * Refuses anything that is not a Know Your City draft; the write is guarded
 * on status 'draft' and read back.
 */
export async function approveKnowYourCity(supabase, id, approvedBy, now = Date.now()) {
  if (typeof approvedBy !== "string" || !approvedBy) return { ok: false, error: "no approver" };
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  const found = await supabase.from("games").select("id,type,status,payload").eq("id", gameId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  if (!isKnowYourCity(found.data)) return { ok: false, error: `game ${gameId} is not a Know Your City quiz` };
  if (found.data.status !== "draft") return { ok: false, error: `game ${gameId} is ${found.data.status}, not a draft` };
  const when = new Date(now).toISOString();
  const up = await supabase.from("games").update({ status: "published", published_at: when, approved_by: approvedBy })
    .eq("id", gameId).eq("status", "draft").select("id,status");
  if (up.error) return { ok: false, error: `could not publish game ${gameId}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || up.data[0].status !== "published") {
    return { ok: false, error: `game ${gameId} was not published (it changed underneath this click)` };
  }
  return { ok: true };
}
