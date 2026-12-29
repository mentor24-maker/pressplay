/**
 * PressPlay Today — the admin Games manager's reading and writing (PP-48).
 *
 * One place for every game in the `games` table, of every type and status:
 * - listGames: every row, newest first, optionally filtered by type and status;
 * - summarizeGame: a title and one-line preview for any payload shape;
 * - publishGame / unpublishGame / retireGame: the only status changes, each
 *   guarded on the row still being in the status it was shown in, then read back.
 *
 * The game tickets (PP-41 to PP-43) call these rather than adding their own
 * approve step. No `@/` imports, so `node --test` can load it with a fake client.
 */
import { payPrediction } from "./predictionPoints.js";
import { FIRST_NEWSROOM, needNewsroom } from "./newsrooms.js";

export const GAME_TYPES = ["quiz", "predict", "poll", "satire"];
export const GAME_STATUSES = ["draft", "approved", "published", "retired"];

export const TYPE_LABELS = { quiz: "Quiz", predict: "Predict", poll: "Poll", satire: "Satire" };
export const STATUS_LABELS = { draft: "Draft", approved: "Approved", published: "Published", retired: "Retired" };

/** Rows per page: Supabase stops at 1,000 rows without an error. Same as adminStories.js. */
export const PAGE_ROWS = 1000;

/** `newsroom_id` is for the admin pages only (PP-126): it says whose feedback a game's page may show. Nothing public reads these columns. */
const COLUMNS = "id,type,status,payload,created_at,created_by,published_at,newsroom_id,story:stories(title,url,source)";

/** Why a second newsroom cannot publish yet: the public pages show the newest published game whoever made it, so its quiz would replace the first newsroom's (PP-136). */
export const NO_PAGE_YET_MESSAGE = "Your newsroom has no page for readers yet, so its games cannot be published.";

/** A filter value only counts when it is on the list; anything else is ignored. */
export function cleanFilter(value, allowed) {
  return typeof value === "string" && allowed.includes(value) ? value : null;
}

/**
 * One newsroom's games, newest first, every page. Returns { rows } or { error }.
 * `newsroomId` is required (PP-136): leaving it out throws, it never shows newsroom 1's games or everyone's.
 */
export async function listGames(supabase, { type, status, newsroomId } = {}, { pageRows = PAGE_ROWS } = {}) {
  needNewsroom(newsroomId);
  const t = cleanFilter(type, GAME_TYPES);
  const s = cleanFilter(status, GAME_STATUSES);
  const rows = [];
  for (let from = 0; ; from += pageRows) {
    let q = supabase.from("games").select(COLUMNS).eq("newsroom_id", newsroomId);
    if (t) q = q.eq("type", t);
    if (s) q = q.eq("status", s);
    const { data, error } = await q.order("id", { ascending: false }).range(from, from + pageRows - 1);
    if (error) return { error: error.message };
    rows.push(...(data || []));
    if (!data || data.length < pageRows) break;
  }
  return { rows };
}

function text(v) {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") for (const k of ["question", "headline", "text", "title"]) if (typeof v[k] === "string") return v[k].trim();
  return "";
}

function count(n, noun) {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** { title, preview } for any payload: questions, items, headlines or a single question. */
export function summarizeGame(game) {
  const p = game && typeof game.payload === "object" && game.payload ? game.payload : {};
  const title = typeof p.title === "string" && p.title.trim() ? p.title.trim() : "";
  const lists = [["questions", "question"], ["items", "item"], ["headlines", "headline"]];
  for (const [key, noun] of lists) {
    if (Array.isArray(p[key]) && p[key].length) {
      const first = text(p[key][0]);
      return { title: title || TYPE_LABELS[game.type] || "Game", preview: `${first ? `${first} ` : ""}(${count(p[key].length, noun)})`.trim() };
    }
  }
  if (typeof p.question === "string" && p.question.trim()) {
    return { title: title || TYPE_LABELS[game.type] || "Game", preview: p.question.trim() };
  }
  return { title: "(unrecognised game)", preview: "(unrecognised game)" };
}

/** Which buttons a status allows. */
export function actionsFor(status) {
  return {
    publish: status === "draft" || status === "approved",
    unpublish: status === "published",
    retire: GAME_STATUSES.includes(status) && status !== "retired",
  };
}

const CHANGES = {
  publish: { from: ["draft", "approved"], label: "a draft or approved", verb: "publish" },
  unpublish: { from: ["published"], label: "published", verb: "unpublish" },
  retire: { from: ["draft", "approved", "published"], label: "not retired", verb: "retire" },
};

async function change(supabase, kind, id, { expected, userId, newsroomId, now = Date.now() } = {}) {
  needNewsroom(newsroomId);
  const spec = CHANGES[kind];
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  if (kind === "publish" && (typeof userId !== "string" || !userId)) return { ok: false, error: "no approver" };
  const found = await supabase.from("games").select("id,status,payload").eq("id", gameId).eq("newsroom_id", newsroomId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  if (kind === "publish" && newsroomId !== FIRST_NEWSROOM) return { ok: false, error: NO_PAGE_YET_MESSAGE };
  const current = found.data.status;
  if (expected && expected !== current) return { ok: false, error: `game ${gameId} is ${current}, not ${expected} (it changed since you opened the page)` };
  if (!spec.from.includes(current)) {
    return { ok: false, error: kind === "retire" ? `game ${gameId} is already retired` : `game ${gameId} is ${current}, not ${spec.label}` };
  }
  const patch = kind === "publish"
    ? { status: "published", published_at: new Date(now).toISOString(), approved_by: userId }
    : kind === "unpublish" ? { status: "draft", published_at: null }
    // The time is kept in the payload (no database change) so the points can tell when a newer round stopped replacing an older one (PP-107).
    : { status: "retired", payload: { ...(found.data.payload && typeof found.data.payload === "object" ? found.data.payload : {}), retired_at: new Date(now).toISOString() } };
  const up = await supabase.from("games").update(patch).eq("id", gameId).eq("newsroom_id", newsroomId).eq("status", current).select("id,status");
  if (up.error) return { ok: false, error: `could not ${spec.verb} game ${gameId}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || up.data[0].status !== patch.status) {
    return { ok: false, error: `game ${gameId} was not changed (it changed underneath this click)` };
  }
  return { ok: true, status: patch.status };
}

/** draft or approved -> published, with published_at and approved_by. `userId` is the signed-in user. */
export const publishGame = (supabase, id, opts) => change(supabase, "publish", id, opts);
/** published -> draft, so it leaves the public site. */
export const unpublishGame = (supabase, id, opts) => change(supabase, "unpublish", id, opts);
/** any status but retired -> retired. */
export const retireGame = (supabase, id, opts) => change(supabase, "retire", id, opts);

/**
 * Record the real outcome of a published What Happens Next? question (PP-42).
 * `outcome` is the index of the winning option; `note` is an optional one-line
 * explanation shown to readers. Only a published predict game takes one, the
 * write is guarded on the status it was read in, and read back. Recording
 * again replaces the earlier outcome (a correction).
 *
 * Then the points follow (PP-108, src/lib/predictionPoints.js): every registered
 * player whose saved pick matches is paid, and a correction takes back what was
 * paid for the wrong option. The result is saved first and stays saved if the
 * payment fails: the reply is { ok: true, outcome, payment } where `payment` is
 * { ok: true, paid, takenBack } or { error }, and recording the result again
 * finishes a payment that failed (nobody is paid twice).
 */
export async function recordOutcome(supabase, id, { outcome, note, now = Date.now(), staffId = null, newsroomId } = {}) {
  needNewsroom(newsroomId);
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  const found = await supabase.from("games").select("id,type,status,payload").eq("id", gameId).eq("newsroom_id", newsroomId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  const g = found.data;
  if (g.type !== "predict") return { ok: false, error: `game ${gameId} is not a What Happens Next? question` };
  if (g.status !== "published") return { ok: false, error: `game ${gameId} is ${g.status}: publish it before recording its result` };
  const options = Array.isArray(g.payload?.options) ? g.payload.options : [];
  const pick = typeof outcome === "string" && /^\d+$/.test(outcome) ? Number(outcome) : outcome;
  if (!Number.isInteger(pick) || pick < 0 || pick >= options.length) return { ok: false, error: "choose which option happened" };
  const cleanNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
  // Recording the same result again (to finish a payment that failed) keeps the day it was first recorded: the points are dated by it.
  const same = g.payload?.outcome === pick && typeof g.payload?.resolved_at === "string" && g.payload.resolved_at !== "";
  const payload = { ...g.payload, outcome: pick, outcome_note: cleanNote, resolved_at: same ? g.payload.resolved_at : new Date(now).toISOString() };
  const up = await supabase.from("games").update({ payload }).eq("id", gameId).eq("newsroom_id", newsroomId).eq("status", "published").select("id,payload");
  if (up.error) return { ok: false, error: `could not record the result for game ${gameId}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || up.data[0].payload?.outcome !== pick) {
    return { ok: false, error: `game ${gameId} was not changed (it changed underneath this click)` };
  }
  let paying = up.data[0].payload;
  let payment = await payPrediction(supabase, { id: gameId, type: "predict", payload: paying }, { staffId, now });
  // Two people recording different results at nearly the same moment can each pay for their own: read the result again
  // and settle once more while it is not the one just paid for (the last result recorded always ends up the one paid).
  for (let again = 0; again < 3 && payment.ok; again += 1) {
    const latest = await supabase.from("games").select("id,payload").eq("id", gameId).maybeSingle();
    if (latest.error || !latest.data) {
      payment = { error: `the result was saved, but it could not be read again to check the payment: ${latest.error?.message ?? "game not found"}` };
      break;
    }
    if (latest.data.payload?.outcome === paying.outcome) break;
    paying = latest.data.payload;
    const more = await payPrediction(supabase, { id: gameId, type: "predict", payload: paying }, { staffId, now });
    payment = more.ok ? { ok: true, paid: payment.paid + more.paid, takenBack: payment.takenBack + more.takenBack } : more;
  }
  return { ok: true, outcome: pick, payment };
}

// ---------------------------------------------------------------------------
// Editing a drafted game before it goes live (PP-50).
//
// Only what is already there is edited (no adding or removing a question or a
// headline), and only while the game is a draft or approved: readers may have
// played a published one. Each payload shape has its own checks; fields the
// drafter keeps for itself (model, story_guid, url, source, local, format, a
// headline's kind) are copied through untouched.
// ---------------------------------------------------------------------------

/** Statuses a game may be edited in. */
export const EDITABLE_STATUSES = ["draft", "approved"];
export const canEdit = (status) => EDITABLE_STATUSES.includes(status);
export const NOT_EDITABLE_MESSAGE = "Unpublish it first to edit it.";

const BLANK = "_____"; // the same marker src/lib/localHeadline.js writes
const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const hasDuplicate = (list) => new Set(list.map((s) => s.toLowerCase())).size !== list.length;

/** Which edit form a game gets: "questions", "items", "predict", "poll", "satire", or null for a shape this form does not know. */
export function editShape(game) {
  const p = game && game.payload && typeof game.payload === "object" ? game.payload : null;
  if (!p) return null;
  if (game.type === "quiz" && Array.isArray(p.questions) && p.questions.length) return "questions";
  if (game.type === "quiz" && Array.isArray(p.items) && p.items.length) return "items";
  if (game.type === "predict" && typeof p.question === "string" && Array.isArray(p.options)) return "predict";
  if (game.type === "poll" && typeof p.question === "string" && Array.isArray(p.choices)) return "poll";
  if (game.type === "satire" && Array.isArray(p.headlines) && p.headlines.length) return "satire";
  return null;
}

/** The option fields `${prefix}opt0`, `${prefix}opt1`, ... as a list, one per existing option (the count never changes). */
const readList = (f, prefix, n) => Array.from({ length: n }, (_, j) => clean(f[`${prefix}${j}`]));

function checkOptions(who, options) {
  if (options.length < 2) return `${who} needs at least two options.`;
  if (options.some((o) => !o)) return `${who} has an empty option.`;
  if (hasDuplicate(options)) return `${who} has two options that are the same.`;
  return null;
}

/**
 * The per-question checks the edit form and the New game form share (PP-74):
 * question not empty, at least two choices, none empty, none the same, a right
 * answer marked. Returns { question, options, answer } or { error }.
 */
export function checkQuestionCore(who, { question, options, rawAnswer }) {
  const q = clean(question);
  if (!q) return { error: `${who} is empty.` };
  const bad = checkOptions(who, options);
  if (bad) return { error: bad };
  const raw = typeof rawAnswer === "number" ? String(rawAnswer) : rawAnswer;
  const answer = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : null;
  if (answer === null || answer >= options.length) return { error: `${who} has no right answer.` };
  return { question: q, options, answer };
}

function editQuestions(payload, f) {
  const out = [];
  for (let i = 0; i < payload.questions.length; i++) {
    const old = payload.questions[i] && typeof payload.questions[i] === "object" ? payload.questions[i] : {};
    const who = `Question ${i + 1}`;
    // A neighborhood quiz question (localNeighborhood.js) has a `clue` and a `place`, not a `question`.
    const hood = typeof old.clue === "string" && typeof old.question !== "string";
    const options = readList(f, `q${i}.opt`, Array.isArray(old.options) ? old.options.length : 0);
    const core = checkQuestionCore(who, { question: f[`q${i}.question`], options, rawAnswer: f[`q${i}.answer`] });
    if (core.error) return { error: core.error };
    const { question, answer } = core;
    const explanation = clean(f[`q${i}.explanation`]);
    if (clean(old.explanation) && !explanation) return { error: `${who} has lost its explanation.` };
    if (hood) {
      const place = options[answer];
      if (question.toLowerCase().includes(place.toLowerCase())) return { error: `${who}'s clue still shows the right place.` };
      out.push({ ...old, clue: question, options, answer, place });
      continue;
    }
    out.push({ ...old, question, options, answer, ...(clean(old.explanation) || explanation ? { explanation } : {}) });
  }
  return { payload: { ...payload, questions: out } };
}

function editItems(payload, f) {
  const out = [];
  for (let i = 0; i < payload.items.length; i++) {
    const old = payload.items[i] && typeof payload.items[i] === "object" ? payload.items[i] : {};
    const who = `Headline ${i + 1}`;
    const blanked = clean(f[`i${i}.blanked`]);
    if (!blanked) return { error: `${who} is empty.` };
    if (!blanked.includes(BLANK)) return { error: `${who} has no blank (${BLANK}) to fill in.` };
    if (blanked.split(BLANK).length !== 2) return { error: `${who} must have exactly one blank (${BLANK}).` };
    const answer = clean(f[`i${i}.answer`]);
    if (!answer) return { error: `${who} has no right answer.` };
    if (!same(clean(blanked.replace(BLANK, () => answer)), clean(old.headline))) return { error: `${who}: the right answer in the blank must give back the real headline.` };
    const wrong = readList(f, `i${i}.wrong`, Array.isArray(old.wrong) ? old.wrong.length : 0);
    if (wrong.length < 1) return { error: `${who} needs at least one wrong option.` };
    if (wrong.some((w) => !w)) return { error: `${who} has an empty wrong option.` };
    if (hasDuplicate([answer, ...wrong])) return { error: `${who} has two options that are the same.` };
    const shown = wrong.find((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(blanked));
    if (shown) return { error: `${who}: the wrong option "${shown}" already shows in the headline.` };
    out.push({ ...old, blanked, answer, wrong });
  }
  return { payload: { ...payload, items: out } };
}

function editPredict(payload, f) {
  const question = clean(f.question);
  if (!question) return { error: "The question is empty." };
  const options = readList(f, "opt", payload.options.length);
  const bad = checkOptions("The question", options);
  if (bad) return { error: bad };
  const date = clean(f.answer_date);
  const t = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) return { error: "The answer date must be a real date like 2026-12-31." };
  // Once a result is recorded, points have been paid for the question as it was written: rewording it would leave those
  // points with nothing to answer to, and a later correction would miss them (PP-108). The date may still change.
  const decided = Number.isInteger(payload.outcome);
  if (decided && (question !== clean(payload.question) || options.some((o, i) => o !== clean(payload.options[i])))) {
    return { error: "A result is already recorded for this question, so its wording and options cannot change." };
  }
  // Keep the stored wording exactly as it is once a result exists: tidying a double space would change the question's key.
  if (decided) return { payload: { ...payload, answer_date: date } };
  return { payload: { ...payload, question, options, answer_date: date } };
}

function editPoll(payload, f) {
  const question = clean(f.question);
  if (!question) return { error: "The question is empty." };
  const choices = readList(f, "opt", payload.choices.length);
  const bad = checkOptions("The poll", choices);
  if (bad) return { error: bad };
  return { payload: { ...payload, question, choices } };
}

function editSatire(payload, f) {
  const out = [];
  for (let i = 0; i < payload.headlines.length; i++) {
    const old = payload.headlines[i] && typeof payload.headlines[i] === "object" ? payload.headlines[i] : {};
    if (old.answer === "fact") { out.push(old); continue; } // a real headline stays as its outlet wrote it
    const headline = clean(f[`h${i}.headline`]);
    if (!headline) return { error: `Headline ${i + 1} is empty.` };
    out.push({ ...old, headline });
  }
  const invented = out.filter((h) => h.answer !== "fact").map((h) => h.headline);
  const real = out.filter((h) => h.answer === "fact").map((h) => clean(h.headline));
  if (invented.some((h) => real.some((r) => same(h, r)))) return { error: "An invented headline copies a real one." };
  if (hasDuplicate(invented)) return { error: "Two invented headlines are the same." };
  return { payload: { ...payload, headlines: out } };
}

const EDITORS = { questions: editQuestions, items: editItems, predict: editPredict, poll: editPoll, satire: editSatire };

/** Check the submitted `fields` (the form's name -> text) against the game and return { payload } (the whole new payload) or { error } in plain words. Writes nothing. */
export function applyEdit(game, fields) {
  const shape = editShape(game);
  if (!shape) return { error: "This game's contents are not in a shape the editor knows." };
  return EDITORS[shape](game.payload, fields && typeof fields === "object" ? fields : {});
}

/** JSON with keys sorted, so two payloads compare equal even when Postgres jsonb stored the keys in another order. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/**
 * Save an edit: only a draft or approved game, checked first, written guarded
 * on the status it was shown in, then read back. Returns { ok: true } or
 * { ok: false, error }. `expected` is the status the page showed.
 */
export async function editGame(supabase, id, { fields, expected, newsroomId } = {}) {
  needNewsroom(newsroomId);
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  const found = await supabase.from("games").select("id,type,status,created_by,newsroom_id,payload").eq("id", gameId).eq("newsroom_id", newsroomId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  const g = found.data;
  if (expected && expected !== g.status) return { ok: false, error: `game ${gameId} is ${g.status}, not ${expected} (it changed since you opened the page)` };
  if (!canEdit(g.status)) return { ok: false, error: `game ${gameId} is ${g.status}. ${NOT_EDITABLE_MESSAGE}` };
  const res = applyEdit(g, fields);
  if (res.error) return { ok: false, error: res.error };
  const up = await supabase.from("games").update({ payload: res.payload }).eq("id", gameId).eq("newsroom_id", newsroomId).eq("status", g.status).select("id,payload");
  if (up.error) return { ok: false, error: `could not save game ${gameId}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || canonical(up.data[0].payload) !== canonical(res.payload)) {
    return { ok: false, error: `game ${gameId} was not saved (it changed underneath this click)` };
  }
  return { ok: true, before: g, after: { ...g, payload: res.payload } };
}

/** One game of the newsroom for the edit page, or { error } / { missing }. Another newsroom's game is `missing`, the same as one that does not exist. */
export async function getGame(supabase, id, newsroomId) {
  needNewsroom(newsroomId);
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { missing: true };
  const { data, error } = await supabase.from("games").select(COLUMNS).eq("id", gameId).eq("newsroom_id", newsroomId).maybeSingle();
  if (error) return { error: error.message };
  return data ? { game: data } : { missing: true };
}

// ---------------------------------------------------------------------------
// Writing a quiz by hand (PP-74): a Daily News Quiz or a Know Your City quiz,
// saved as a draft in the same shape the drafters write.
// ---------------------------------------------------------------------------

/** The two hand-written games: their payload marker, usual title and question count (the drafters' own). */
export const NEW_QUIZ_KINDS = {
  daily_news: { label: "Daily News Quiz", title: "Daily News Quiz", min: 5, max: 7 },
  know_your_city: { label: "Know Your City", title: "Know Your City", min: 3, max: 5 },
};

/** The site name shown beside a story link: "https://www.ksl.com/a/b" -> "ksl.com". "" when it is not a web address. */
export function sourceOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

/**
 * Check a hand-written quiz. `input` is { kind, title, questions: [{ question,
 * options, answer, explanation, url }] }. Returns { payload } in the drafters'
 * shape or { error } in plain words. Writes nothing.
 */
export function checkNewQuiz(input) {
  const spec = input && NEW_QUIZ_KINDS[input.kind];
  if (!spec) return { error: "Choose Daily News Quiz or Know Your City." };
  const title = clean(input.title);
  if (!title) return { error: "The title is empty." };
  const list = Array.isArray(input.questions) ? input.questions : [];
  if (list.length < spec.min || list.length > spec.max) {
    return { error: `${spec.label} needs ${spec.min} to ${spec.max} questions (you have ${list.length}).` };
  }
  const questions = [];
  for (let i = 0; i < list.length; i++) {
    const q = list[i] && typeof list[i] === "object" ? list[i] : {};
    const who = `Question ${i + 1}`;
    const options = (Array.isArray(q.options) ? q.options : []).map(clean);
    const core = checkQuestionCore(who, { question: q.question, options, rawAnswer: q.answer });
    if (core.error) return { error: core.error };
    const explanation = clean(q.explanation);
    if (!explanation) return { error: `${who} has no explanation.` };
    const url = clean(q.url);
    const source = /^https?:\/\//i.test(url) ? sourceOf(url) : "";
    if (!source) return { error: `${who} needs a story link starting with http:// or https://.` };
    questions.push({ question: core.question, options: core.options, answer: core.answer, explanation, url, source });
  }
  const payload = spec === NEW_QUIZ_KINDS.daily_news ? { format: "daily_news", title, questions } : { local: true, title, questions };
  return { payload };
}

/** Save a hand-written quiz as a draft by `userId`, then read it back. Returns { ok: true, id } or { ok: false, error }. */
export async function createGame(supabase, input, { userId, newsroomId } = {}) {
  needNewsroom(newsroomId);
  if (typeof userId !== "string" || !userId) return { ok: false, error: "no author" };
  const res = checkNewQuiz(input);
  if (res.error) return { ok: false, error: res.error };
  const row = { story_id: null, type: "quiz", status: "draft", created_by: userId, newsroom_id: newsroomId, payload: res.payload };
  const ins = await supabase.from("games").insert([row]).select("id");
  if (ins.error) return { ok: false, error: `could not save the game: ${ins.error.message}` };
  const id = ins.data?.[0]?.id;
  if (!ins.data || ins.data.length !== 1 || !Number.isInteger(id)) return { ok: false, error: "the game was not saved (no row came back)" };
  const back = await supabase.from("games").select("id,type,status,created_by,newsroom_id,payload").eq("id", id).maybeSingle();
  if (back.error) return { ok: false, error: `saved game ${id} but could not read it back: ${back.error.message}` };
  const g = back.data;
  if (!g || g.status !== "draft" || g.created_by !== userId || g.newsroom_id !== newsroomId || canonical(g.payload) !== canonical(res.payload)) {
    return { ok: false, error: `game ${id} did not read back as saved` };
  }
  return { ok: true, id };
}
