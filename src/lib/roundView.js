/**
 * PressPlay Today — how the game pages word what a round earned (PP-132). Plain functions, so they can be tested.
 * The numbers are never made up here: they are the ones /api/points-earned sent (src/lib/roundPoints.js).
 */
/** Seconds to wait before each new look at the ledger (the answer route pays after its reply). */
export const LOOK_DELAYS = [900, 1500, 2500, 4000];
/** Looks to make after the points are all paid, for a badge saved a little later (PP-133): the badge check runs after the points and the level are saved. */
export const LINGER_LOOKS = 3;

const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * What to show beside one answered question:
 * { show: "points", points } | { show: "wait" } (owed, not in the ledger yet) | { show: "before" } (an earlier answer counts)
 * | { show: "unsaved" } | { show: "unknown" } | { show: "none" }.
 * `status` is what /api/answers said about this answer ("first", "before", "unsaved", "unknown"): the server decides, so a replay
 * after a reload is told apart from a first play without guessing from times. A visitor sees nothing here (they see the round's total at the end).
 */
export function chipFor(data, question, status) {
  if (status === "before") return { show: "before" };
  if (status === "unsaved") return { show: "unsaved" };
  if (status !== "first") return { show: "unknown" };
  if (!data || !data.registered) return { show: "none" };
  const item = (data.items ?? []).find((i) => i.rule === "correct_answer" && i.question === question);
  if (!item) return { show: "none" };
  return item.paid ? { show: "points", points: item.points } : { show: "wait" };
}

/**
 * The end of a round as { kind, lines, total, waiting }:
 * kind "earned" (signed in; `lines` are paid awards), "would" (a visitor), "before" (played before: no points), "unsaved" (nothing
 * was saved, so nothing is earned), "unknown" (could not tell), or "none".
 * `outcomes` is what /api/answers said about each answer of this play, [{ key, status }]. With no first answer among them, the
 * round was played before and the first answer counts, for a player and a visitor alike. With at least one, the page shows the
 * WHOLE round from the ledger (answers saved before a reload are part of the same round), never a part of it.
 */
export function endOfRound(data, outcomes = []) {
  const none = (kind) => ({ kind, lines: [], total: 0, waiting: false });
  if (!outcomes.some((o) => o.status === "first")) {
    const seen = (status) => outcomes.some((o) => o.status === status);
    return none(seen("before") ? "before" : seen("unsaved") ? "unsaved" : seen("unknown") ? "unknown" : "before");
  }
  if (!data || !Array.isArray(data.items) || data.items.length === 0) return none("none");
  const shown = data.registered ? data.items.filter((i) => i.paid) : data.items;
  const lines = [];
  const right = shown.filter((i) => i.rule === "correct_answer");
  if (right.length) lines.push({ label: plural(right.length, "right answer", "right answers"), points: right.reduce((s, i) => s + i.points, 0) });
  for (const [rule, label] of [["finish_round", "Finishing the round"], ["perfect_round", "A perfect round"]]) {
    const hit = shown.filter((i) => i.rule === rule);
    if (hit.length) lines.push({ label, points: hit.reduce((s, i) => s + i.points, 0) });
  }
  return { kind: data.registered ? "earned" : "would", lines, total: lines.reduce((s, l) => s + l.points, 0), waiting: !!data.registered && data.items.some((i) => !i.paid) };
}

/**
 * Looks at the ledger, and again while it is not all there, keeping the best look so far (PP-132).
 * `look()` returns the reply or null (a look that failed); `waiting(data)` says an award has not arrived. A failed look is tried
 * again like a slow one, and never wipes what an earlier look showed. Returns { data, done }: `done` once nothing more will be tried.
 * `linger(data)` says the page also wants a few more looks once nothing is waiting (at most `lingerLooks`, so it always ends).
 * `onLook({ data, done })` is told after each look so the page can show progress; `sleep` is for tests.
 */
export async function lookUntil({ look, waiting, linger = () => false, lingerLooks = LINGER_LOOKS, previous = null, delays = LOOK_DELAYS, alive = () => true, onLook = () => {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let have = previous;
  let lingered = 0;
  for (let n = 0; ; n += 1) {
    await sleep(delays[Math.min(n, delays.length - 1)]);
    if (!alive()) return { data: have, done: false };
    const got = await look();
    if (!alive()) return { data: have, done: false };
    if (got) have = got;
    let again = n < delays.length && (!got || waiting(got));
    // Everything is paid: look a few more times, for a short, limited while, in case the badge check is still to finish.
    if (!again && got && linger(got) && lingered < lingerLooks) { lingered += 1; again = true; }
    onLook({ data: have, done: !again });
    if (!again) return { data: have, done: true };
  }
}

/**
 * The level to announce, or null. A level is announced only when THIS round's points took the player over it: its starting points
 * are at most their total and above what the total was before the round's paid points (`points` is the whole total, `paid` the
 * round's). So a level reached some other way (a paid prediction, a visit elsewhere) or before a reload is never credited to the
 * round, and nothing is stored on arrival. `stored` is the starting points of the highest level this browser has been told about
 * (null = none), so a level is announced once: the caller then stores the returned `store`.
 */
export function levelMoment(stored, level, points, paid) {
  const none = { announce: null, store: stored };
  if (!level || !Number.isFinite(level.min_points) || !Number.isFinite(points) || !Number.isFinite(paid)) return none;
  const crossed = level.min_points <= points && level.min_points > points - paid;
  const told = Number.isFinite(stored) && stored >= level.min_points;
  return crossed && !told ? { announce: level, store: level.min_points } : none;
}

/** Reads the level this browser has been told about, for one player, or null. */
export function readToldLevel(storage, player) {
  try { const v = storage?.getItem(`pressplay.level.${player}`); return v === null || v === undefined ? null : Number(v); } catch { return null; }
}
export function saveToldLevel(storage, player, value) {
  try { if (Number.isFinite(value)) storage?.setItem(`pressplay.level.${player}`, String(value)); } catch { /* the level is announced again at worst */ }
}

/**
 * The badges to announce at the end of a round (PP-133): those /api/points-earned names that this browser has not been told about
 * (`told` is the list of badge keys it has been told, for this player). Returns { announce: [badge], store: [keys] }, so a badge is
 * announced once and a reload does not say it again. Only an end screen that shows earned points announces anything.
 */
export function badgeMoment(told, badges) {
  const known = new Set(Array.isArray(told) ? told : []);
  const fresh = (Array.isArray(badges) ? badges : []).filter((b) => b && typeof b.key === "string" && !known.has(b.key));
  return { announce: fresh, store: [...known, ...fresh.map((b) => b.key)].slice(-100) };
}

export function readToldBadges(storage, player) {
  try { const v = JSON.parse(storage?.getItem(`pressplay.badges.${player}`) ?? "[]"); return Array.isArray(v) ? v.filter((k) => typeof k === "string") : []; } catch { return []; }
}
export function saveToldBadges(storage, player, keys) {
  try { storage?.setItem(`pressplay.badges.${player}`, JSON.stringify(keys)); } catch { /* announced again at worst */ }
}
