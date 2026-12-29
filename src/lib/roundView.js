/**
 * PressPlay Today — how the game pages word what a round earned (PP-132). Plain functions, so they can be tested.
 * The numbers are never made up here: they are the ones /api/points-earned sent (src/lib/roundPoints.js).
 */
/** A question answered this long ago is an earlier play: the first answer counts, so there is nothing new to show. */
export const FRESH_ANSWER_SECONDS = 300;
/** A round whose newest answer is older than this was finished before: playing it again earns nothing. */
export const FRESH_ROUND_SECONDS = 3600;
/** Seconds to wait before each new look at the ledger (the answer route pays after its reply). */
export const LOOK_DELAYS = [900, 1500, 2500, 4000];

const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * What to show beside one answered question:
 * { show: "points", points } | { show: "wait" } (owed, not in the ledger yet) | { show: "before" } (an earlier answer counts) | { show: "none" }.
 * A visitor sees nothing here (they see the round's total at the end).
 */
export function chipFor(data, question, picked) {
  if (!data || !data.registered) return { show: "none" };
  const item = (data.items ?? []).find((i) => i.rule === "correct_answer" && i.question === question);
  if (!item) return { show: "none" };
  if (item.choice !== picked || item.ageSeconds === null || item.ageSeconds > FRESH_ANSWER_SECONDS) return { show: "before" };
  return item.paid ? { show: "points", points: item.points } : { show: "wait" };
}

/** True while an award owed for this question is not in the ledger yet, so the page should look again. */
export const chipWaiting = (data, question, picked) => chipFor(data, question, picked).show === "wait";

/**
 * The end of a round as { kind, lines, total, waiting }:
 * kind "earned" (signed in; `lines` are paid awards), "would" (a visitor), "before" (played before: no points), or "none".
 */
export function endOfRound(data) {
  if (!data || !Array.isArray(data.items) || data.items.length === 0) return { kind: "none", lines: [], total: 0, waiting: false };
  if (data.registered && (data.newestAge === null || data.newestAge > FRESH_ROUND_SECONDS)) return { kind: "before", lines: [], total: 0, waiting: false };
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

/** Reads the level this browser has been told about, for one player, or null. */
export function readToldLevel(storage, player) {
  try { const v = storage?.getItem(`pressplay.level.${player}`); return v === null || v === undefined ? null : Number(v); } catch { return null; }
}
export function saveToldLevel(storage, player, value) {
  try { if (Number.isFinite(value)) storage?.setItem(`pressplay.level.${player}`, String(value)); } catch { /* the level is announced again at worst */ }
}
