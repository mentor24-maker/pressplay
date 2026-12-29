/**
 * PressPlay Today — what staff think of the games the AI drafts (PP-111).
 *
 * Modelled on StarCaster's Outreach Wizard. Staff rate each question or headline
 * Good or Needs Work, with optional reasons and a note; changing an AI draft's
 * words is kept too, as what it wrote and what they wrote instead. One rating
 * per person per item, which they can change. gameLessons.js turns these rows
 * into the lessons every drafter follows.
 *
 * Each row carries the item's own words, so it still makes sense after the game
 * is edited or removed.
 *
 * Each newsroom's feedback is its own (PP-126): every read and save below takes
 * the newsroom as a required argument, and a call that leaves it out fails.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { questionKey } from "./questionKey.js";
import { needNewsroom } from "./newsrooms.js";

/** Every game the AI drafts, by its drafter's name (drafterCron.js). */
export const GAME_KINDS = Object.freeze([
  { name: "daily-news-quiz", label: "Daily News Quiz" },
  { name: "local-predict", label: "What Happens Next?" },
  { name: "local-quiz", label: "Know Your City" },
  { name: "local-satire", label: "Fact, Fiction, or Satire" },
  { name: "local-poll", label: "Community Pulse" },
  { name: "local-headline", label: "Complete the Local Headline" },
  { name: "local-neighborhood", label: "Guess the Neighborhood" },
]);
export const isKind = (name) => GAME_KINDS.some((k) => k.name === name);
export const kindLabel = (name) => GAME_KINDS.find((k) => k.name === name)?.label || name;

export const RATINGS = Object.freeze({ good: "Good", bad: "Needs Work" });
/** The reasons offered for each rating. Anything else goes in the note. */
export const REASONS = Object.freeze({
  good: ["great topic", "right difficulty", "fun", "well worded", "our readers will care"],
  bad: ["too easy", "too hard", "confusing", "dull topic", "wrong tone", "not for our readers", "inaccurate"],
});
export const MAX_NOTE = 500;
const MAX_TEXT = 1200;

/** Which drafter makes this kind of game, or null when none does. */
export function kindOf(game) {
  const p = game?.payload;
  if (!p) return null;
  if (game.type === "satire") return "local-satire";
  if (game.type === "predict") return "local-predict";
  if (game.type === "poll") return "local-poll";
  if (game.type !== "quiz") return null;
  if (p.format === "daily_news") return "daily-news-quiz";
  if (p.format === "headline") return "local-headline";
  if (p.format === "neighborhood") return "local-neighborhood";
  return p.local === true && !p.format ? "local-quiz" : null;
}

const str = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const list = (v) => (Array.isArray(v) ? v.map(str) : []);

/** One question or headline: `title` is what staff see beside the buttons; `text` is all of it, as the lessons are drawn from it. */
function item(title, lines) {
  const text = [title, ...lines].filter(Boolean).join("\n").slice(0, MAX_TEXT);
  return { key: questionKey(text, []), title, text };
}

/** Everything in a game that can be rated, in its own order. */
export function itemsOf(game) {
  const p = game?.payload;
  if (!p) return [];
  if (Array.isArray(p.questions)) {
    return p.questions.filter((q) => str(q?.question)).map((q) => {
      const options = list(q.options);
      const right = Number.isInteger(q.answer) ? options[q.answer] : str(q.answer);
      return item(str(q.question), [
        options.length ? `Options: ${options.join(" / ")}` : "",
        right ? `Right answer: ${right}` : "",
        str(q.explanation) ? `Explanation: ${str(q.explanation)}` : "",
      ]);
    });
  }
  if (Array.isArray(p.headlines)) return p.headlines.filter((h) => str(h?.headline)).map((h) => item(str(h.headline), [`Answer: ${str(h.answer)}`]));
  if (Array.isArray(p.items)) return p.items.filter((h) => str(h?.blanked)).map((h) => item(str(h.blanked), [`Right answer: ${str(h.answer)}`, `Wrong choices: ${list(h.wrong).join(" / ")}`]));
  if (str(p.question)) return [item(str(p.question), [`Options: ${list(p.options || p.choices).join(" / ")}`, str(p.answer_date) ? `Decision due: ${str(p.answer_date)}` : ""])];
  return [];
}

/** A rating as sent by the page: { rating, reasons, note } or { error }. Reasons that belong to the other rating are dropped. */
export function readRating({ rating, reasons, note }) {
  if (!Object.hasOwn(RATINGS, rating ?? "")) return { error: "Choose Good or Needs Work." };
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > MAX_NOTE) return { error: `The note is ${text.length} characters; ${MAX_NOTE} at most.` };
  const sent = Array.isArray(reasons) ? reasons : [];
  return { rating, reasons: REASONS[rating].filter((r) => sent.includes(r)), note: text };
}

const ONE_EACH = "game_id,item_key,user_id,source";

/** Save one person's rating of one item, in place of their earlier one. Returns { ok, kind } or { ok: false, error }. A game of another newsroom is refused. */
export async function saveRating(supabase, { newsroomId, gameId, itemKey, userId, now = Date.now(), ...input }) {
  needNewsroom(newsroomId);
  const read = readRating(input);
  if (read.error) return { ok: false, error: read.error };
  const id = Number(gameId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: "no such game" };
  const found = await supabase.from("games").select("id,type,created_by,newsroom_id,payload").eq("id", id).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${id}: ${found.error.message}` };
  if (found.data && found.data.newsroom_id !== newsroomId) return { ok: false, error: "This game belongs to another newsroom, so you cannot rate it." };
  const kind = kindOf(found.data);
  const it = itemsOf(found.data).find((x) => x.key === itemKey);
  if (!kind || !it) return { ok: false, error: "This has changed since you opened the page. Reload it and rate it again." };
  if (found.data.created_by !== "ai") return { ok: false, error: "Only games the AI drafted are rated." };
  try {
    if ((await editsOf(supabase, newsroomId, id)).some((e) => e.final_text === it.text)) return { ok: false, error: "These are an editor's words now, not the AI's. The edit itself is already feedback." };
  } catch (e) {
    return { ok: false, error: `Your rating was not saved: ${e.message}` };
  }
  const row = {
    newsroom_id: newsroomId, game_id: id, kind, item_key: it.key, item_text: it.text, user_id: userId, source: "rating",
    rating: read.rating, reasons: read.reasons, note: read.note, final_text: "", updated_at: new Date(now).toISOString(),
  };
  const saved = await supabase.from("game_feedback").upsert([row], { onConflict: ONE_EACH }).select("id,rating");
  if (saved.error) return { ok: false, error: `Your rating was not saved: ${saved.error.message}` };
  if (saved.data?.length !== 1 || saved.data[0].rating !== read.rating) return { ok: false, error: "Your rating was not saved: it did not come back from the database." };
  return { ok: true, kind };
}

/** The items whose words an edit changed: [{ key, before, after }]. None when items were added or removed, since they can no longer be matched. */
export function changedItems(before, after) {
  const a = itemsOf(before);
  const b = itemsOf(after);
  if (a.length !== b.length) return [];
  return a.flatMap((x, i) => (x.text === b[i].text ? [] : [{ key: x.key, before: x.text, after: b[i].text }]));
}

/** The edits this newsroom kept for one game: [{ item_key, item_text, final_text }]. Throws when they cannot be read. */
async function editsOf(supabase, newsroomId, gameId) {
  const { data, error } = await supabase.from("game_feedback").select("item_key,item_text,final_text").eq("newsroom_id", newsroomId).eq("game_id", gameId).eq("source", "edit");
  if (error) throw error;
  return data || [];
}

/**
 * Keep an edit to an AI draft as feedback. Returns { ok, kind, count } or { ok: false, error }.
 * A second edit of the same question still counts from the AI's own first words,
 * and putting those words back takes the feedback away again.
 * `before` must carry its `newsroom_id`: an edit to another newsroom's game is not kept as feedback for either newsroom.
 */
export async function recordEdits(supabase, before, after, { newsroomId, userId, now = Date.now() }) {
  needNewsroom(newsroomId);
  const kind = kindOf(before);
  const changed = before?.created_by === "ai" && kind && before.newsroom_id === newsroomId ? changedItems(before, after) : [];
  if (!changed.length) return { ok: true, kind, count: 0 };
  let edits;
  try { edits = await editsOf(supabase, newsroomId, before.id); } catch (e) { return { ok: false, error: e.message }; }
  const rows = [];
  for (const c of changed) {
    const first = edits.find((e) => e.final_text === c.before);
    const original = first ? { key: first.item_key, text: first.item_text } : { key: c.key, text: c.before };
    if (first) {
      const gone = await supabase.from("game_feedback").delete().eq("newsroom_id", newsroomId).eq("game_id", before.id).eq("source", "edit").eq("item_key", original.key);
      if (gone.error) return { ok: false, error: gone.error.message };
    }
    if (original.text !== c.after) {
      rows.push({
        newsroom_id: newsroomId, game_id: before.id, kind, item_key: original.key, item_text: original.text, user_id: userId, source: "edit",
        rating: null, reasons: [], note: "", final_text: c.after, updated_at: new Date(now).toISOString(),
      });
    }
  }
  if (!rows.length) return { ok: true, kind, count: 0 };
  const saved = await supabase.from("game_feedback").upsert(rows, { onConflict: ONE_EACH }).select("id");
  if (saved.error || saved.data?.length !== rows.length) return { ok: false, error: saved.error?.message || "not every change came back from the database" };
  return { ok: true, kind, count: rows.length };
}

/**
 * A game's items as one person sees them: [{ key, title, details, edited, mine }], where
 * `details` are the lines under it (options, right answer),
 * `mine` is their rating ({ rating, reasons, note }) or null, and `edited` is
 * true when the words are an editor's now, so there is nothing of the AI's to
 * rate. Throws when the feedback cannot be read. Only this newsroom's feedback is read.
 */
export async function itemsToRate(supabase, newsroomId, game, userId) {
  needNewsroom(newsroomId);
  const [ratings, edits] = await Promise.all([
    supabase.from("game_feedback").select("item_key,rating,reasons,note").eq("newsroom_id", newsroomId).eq("game_id", game.id).eq("user_id", userId).eq("source", "rating"),
    editsOf(supabase, newsroomId, game.id),
  ]);
  if (ratings.error) throw ratings.error;
  return itemsOf(game).map(({ key, title, text }) => {
    const r = (ratings.data || []).find((x) => x.item_key === key);
    return { key, title, details: text.split("\n").slice(1), edited: edits.some((e) => e.final_text === text), mine: r ? { rating: r.rating, reasons: r.reasons || [], note: r.note || "" } : null };
  });
}

/** The newest AI games of this newsroom that this person has not rated or edited, of the last `scan`: [{ id, kind, status, created_at }]. Throws when they cannot be read. */
export async function gamesToRate(supabase, newsroomId, userId, { scan = 40, limit = 10 } = {}) {
  needNewsroom(newsroomId);
  const { data, error } = await supabase.from("games").select("id,type,status,created_at,payload").eq("newsroom_id", newsroomId).eq("created_by", "ai").neq("status", "retired").order("id", { ascending: false }).limit(scan);
  if (error) throw error;
  const games = (data || []).map((g) => ({ ...g, kind: kindOf(g) })).filter((g) => g.kind);
  if (!games.length) return [];
  const done = await supabase.from("game_feedback").select("game_id").eq("newsroom_id", newsroomId).eq("user_id", userId).in("game_id", games.map((g) => g.id));
  if (done.error) throw done.error;
  const seen = new Set(done.data.map((d) => d.game_id));
  return games.filter((g) => !seen.has(g.id)).slice(0, limit).map(({ id, kind, status, created_at }) => ({ id, kind, status, created_at }));
}

/** The newest feedback on one kind of game, from everyone in this newsroom, newest first. Throws when it cannot be read. */
export async function recentFeedback(supabase, newsroomId, kind, limit) {
  needNewsroom(newsroomId);
  const { data, error } = await supabase.from("game_feedback")
    .select("id,game_id,kind,item_text,source,rating,reasons,note,final_text,updated_at")
    .eq("newsroom_id", newsroomId).eq("kind", kind).order("updated_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

export const SCORE_WINDOW = 20;
/** How the AI is doing: Good ratings among the newest 20, and among the 20 before those. Edits are not ratings, so they are left out. */
export function scoreOf(rows) {
  const rated = rows.filter((r) => r.source === "rating");
  const count = (part) => ({ good: part.filter((r) => r.rating === "good").length, of: part.length });
  return { now: count(rated.slice(0, SCORE_WINDOW)), before: count(rated.slice(SCORE_WINDOW, SCORE_WINDOW * 2)) };
}

/** The score in words. The earlier 20 are compared only once there are 20 of them. */
export function scoreLine({ now, before }) {
  if (!now.of) return "No ratings yet.";
  const line = `Good: ${now.good} of the last ${now.of} ${now.of === 1 ? "rating" : "ratings"}.`;
  return before.of === SCORE_WINDOW ? `${line} It was ${before.good} of the ${SCORE_WINDOW} before that.` : line;
}
