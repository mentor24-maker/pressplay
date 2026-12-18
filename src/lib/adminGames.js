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
export const GAME_TYPES = ["quiz", "predict", "poll", "satire"];
export const GAME_STATUSES = ["draft", "approved", "published", "retired"];

export const TYPE_LABELS = { quiz: "Quiz", predict: "Predict", poll: "Poll", satire: "Satire" };
export const STATUS_LABELS = { draft: "Draft", approved: "Approved", published: "Published", retired: "Retired" };

/** Rows per page: Supabase stops at 1,000 rows without an error. Same as adminStories.js. */
export const PAGE_ROWS = 1000;

const COLUMNS = "id,type,status,payload,created_at,published_at,story:stories(title,url,source)";

/** A filter value only counts when it is on the list; anything else is ignored. */
export function cleanFilter(value, allowed) {
  return typeof value === "string" && allowed.includes(value) ? value : null;
}

/** Every game, newest first, every page. Returns { rows } or { error }. */
export async function listGames(supabase, { type, status } = {}, { pageRows = PAGE_ROWS } = {}) {
  const t = cleanFilter(type, GAME_TYPES);
  const s = cleanFilter(status, GAME_STATUSES);
  const rows = [];
  for (let from = 0; ; from += pageRows) {
    let q = supabase.from("games").select(COLUMNS);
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

async function change(supabase, kind, id, { expected, userId, now = Date.now() } = {}) {
  const spec = CHANGES[kind];
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  if (kind === "publish" && (typeof userId !== "string" || !userId)) return { ok: false, error: "no approver" };
  const found = await supabase.from("games").select("id,status").eq("id", gameId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  const current = found.data.status;
  if (expected && expected !== current) return { ok: false, error: `game ${gameId} is ${current}, not ${expected} (it changed since you opened the page)` };
  if (!spec.from.includes(current)) {
    return { ok: false, error: kind === "retire" ? `game ${gameId} is already retired` : `game ${gameId} is ${current}, not ${spec.label}` };
  }
  const patch = kind === "publish"
    ? { status: "published", published_at: new Date(now).toISOString(), approved_by: userId }
    : kind === "unpublish" ? { status: "draft", published_at: null } : { status: "retired" };
  const up = await supabase.from("games").update(patch).eq("id", gameId).eq("status", current).select("id,status");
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
 */
export async function recordOutcome(supabase, id, { outcome, note, now = Date.now() } = {}) {
  const gameId = Number(id);
  if (!Number.isInteger(gameId) || gameId <= 0) return { ok: false, error: "no such game" };
  const found = await supabase.from("games").select("id,type,status,payload").eq("id", gameId).maybeSingle();
  if (found.error) return { ok: false, error: `could not read game ${gameId}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `game ${gameId} does not exist` };
  const g = found.data;
  if (g.type !== "predict") return { ok: false, error: `game ${gameId} is not a What Happens Next? question` };
  if (g.status !== "published") return { ok: false, error: `game ${gameId} is ${g.status}: publish it before recording its result` };
  const options = Array.isArray(g.payload?.options) ? g.payload.options : [];
  const pick = typeof outcome === "string" && /^\d+$/.test(outcome) ? Number(outcome) : outcome;
  if (!Number.isInteger(pick) || pick < 0 || pick >= options.length) return { ok: false, error: "choose which option happened" };
  const cleanNote = typeof note === "string" ? note.trim().slice(0, 300) : "";
  const payload = { ...g.payload, outcome: pick, outcome_note: cleanNote, resolved_at: new Date(now).toISOString() };
  const up = await supabase.from("games").update({ payload }).eq("id", gameId).eq("status", "published").select("id,payload");
  if (up.error) return { ok: false, error: `could not record the result for game ${gameId}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || up.data[0].payload?.outcome !== pick) {
    return { ok: false, error: `game ${gameId} was not changed (it changed underneath this click)` };
  }
  return { ok: true, outcome: pick };
}
