/**
 * PressPlay Today — how the game pages word what a round earned (PP-132). Plain functions, so they can be tested.
 * The numbers are never made up here: they are the ones /api/points-earned sent (src/lib/roundPoints.js).
 */
/** Seconds to wait before each new look at the ledger (the answer route pays after its reply). */
export const LOOK_DELAYS = [900, 1500, 2500, 4000];

const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * What to show beside one answered question:
 * { show: "points", points } | { show: "wait" } (owed, not in the ledger yet) | { show: "before" } (an earlier answer counts) | { show: "none" }.
 * `fresh` is what /api/answers said about this answer: true only for the first answer saved to the question (so a replay after a
 * reload is told apart from a first play without guessing from times). A visitor sees nothing here (they see the round's total at the end).
 */
export function chipFor(data, question, fresh) {
  if (fresh !== true) return { show: "before" };
  if (!data || !data.registered) return { show: "none" };
  const item = (data.items ?? []).find((i) => i.rule === "correct_answer" && i.question === question);
  if (!item) return { show: "none" };
  return item.paid ? { show: "points", points: item.points } : { show: "wait" };
}

/**
 * The end of a round as { kind, lines, total, waiting }:
 * kind "earned" (signed in; `lines` are paid awards), "would" (a visitor), "before" (played before: no points), or "none".
 * `freshKeys` are the questions whose answer this play was the first saved (from /api/answers). With none, the round was
 * played before and the first answer counts, for a player and a visitor alike. Right answers are counted only for those questions.
 */
export function endOfRound(data, freshKeys = []) {
  if (freshKeys.length === 0) return { kind: "before", lines: [], total: 0, waiting: false };
  if (!data || !Array.isArray(data.items) || data.items.length === 0) return { kind: "none", lines: [], total: 0, waiting: false };
  const mine = data.items.filter((i) => i.rule !== "correct_answer" || freshKeys.includes(i.question));
  const shown = data.registered ? mine.filter((i) => i.paid) : mine;
  const lines = [];
  const right = shown.filter((i) => i.rule === "correct_answer");
  if (right.length) lines.push({ label: plural(right.length, "right answer", "right answers"), points: right.reduce((s, i) => s + i.points, 0) });
  for (const [rule, label] of [["finish_round", "Finishing the round"], ["perfect_round", "A perfect round"]]) {
    const hit = shown.filter((i) => i.rule === rule);
    if (hit.length) lines.push({ label, points: hit.reduce((s, i) => s + i.points, 0) });
  }
  return { kind: data.registered ? "earned" : "would", lines, total: lines.reduce((s, l) => s + l.points, 0), waiting: !!data.registered && mine.some((i) => !i.paid) };
}

/**
 * Looks at the ledger, and again while it is not all there, keeping the best look so far (PP-132).
 * `look()` returns the reply or null (a look that failed); `waiting(data)` says an award has not arrived. A failed look is tried
 * again like a slow one, and never wipes what an earlier look showed. Returns { data, done }: `done` once nothing more will be tried.
 * `onLook({ data, done })` is told after each look so the page can show progress; `sleep` is for tests.
 */
export async function lookUntil({ look, waiting, previous = null, delays = LOOK_DELAYS, alive = () => true, onLook = () => {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let have = previous;
  for (let n = 0; ; n += 1) {
    await sleep(delays[Math.min(n, delays.length - 1)]);
    if (!alive()) return { data: have, done: false };
    const got = await look();
    if (!alive()) return { data: have, done: false };
    if (got) have = got;
    const again = n < delays.length && (!got || waiting(got));
    onLook({ data: have, done: !again });
    if (!again) return { data: have, done: true };
  }
}

/**
 * The level to announce, or null. `stored` is the starting points of the highest level this browser has already been told
 * about (null = never told: nothing is announced, the level is just noted). A level is announced once: the caller then
 * stores the returned `store` value.
 */
export function levelMoment(stored, level) {
  if (!level || !Number.isFinite(level.min_points)) return { announce: null, store: stored };
  if (stored === null || !Number.isFinite(stored)) return { announce: null, store: level.min_points };
  if (level.min_points > stored) return { announce: level, store: level.min_points };
  return { announce: null, store: stored };
}

/**
 * What to store for a level seen on arrival at a page, silently (never announced): the first visit stores it, and so does a higher
 * level than the one stored, because a level reached some other way (a paid prediction, say) must not be credited to the next round.
 * Returns the value to store, or null for nothing to store.
 */
export function noteMoment(stored, level) {
  if (!level || !Number.isFinite(level.min_points)) return null;
  return stored === null || !Number.isFinite(stored) || level.min_points > stored ? level.min_points : null;
}

/** Reads the level this browser has been told about, for one player, or null. */
export function readToldLevel(storage, player) {
  try { const v = storage?.getItem(`pressplay.level.${player}`); return v === null || v === undefined ? null : Number(v); } catch { return null; }
}
export function saveToldLevel(storage, player, value) {
  try { if (Number.isFinite(value)) storage?.setItem(`pressplay.level.${player}`, String(value)); } catch { /* the level is announced again at worst */ }
}
