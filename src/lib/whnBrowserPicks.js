/**
 * PressPlay Today — which What Happens Next? picks kept in a browser may be shown, sent or kept (PP-108).
 *
 * A pick the server never received stays in the browser. On a shared computer it must never end up as another person's
 * answer, and it must never lock the wrong option if the question was reworded or its options reordered. So each
 * browser pick is stored as { choice, key, owner }:
 *
 * - `key` is the question's key AS IT WAS WRITTEN when the pick was made (questionKey of the question and options);
 * - `owner` is the account the pick was made under, or null for a visitor's pick.
 *
 * A pick is USABLE for a page only if its key matches the question as written now AND its owner is empty or the player
 * in front of the page. Nothing from the browser is shown or sent until the account check has finished; this module
 * only decides, it touches no storage. A pick stored the old way (a bare option number) has no key, so it is never
 * usable: it cannot be tied to a wording.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { questionKey } from "./questionKey.js";
import { isOpenNow, validPick } from "./whatHappensNext.js";

/** The key of a question as the page shows it ({ question, options }, already trimmed). */
export const keyOfQuestion = (p) => questionKey(p.question, p.options);

/** One stored pick as { choice, key, owner }, or null when it is not in the stored shape (a bare number is the old shape). */
function entryOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (!Number.isInteger(value.choice) || typeof value.key !== "string" || value.key === "") return null;
  return { choice: value.choice, key: value.key, owner: typeof value.owner === "string" && value.owner !== "" ? value.owner : null };
}

/** A new stored pick for question `p`, made under `owner` (null for a visitor). */
export const makeEntry = (p, choice, owner = null) => ({ choice, key: keyOfQuestion(p), owner: owner || null });

/** Is this stored pick one the page may use now? Same question as written now, and a visitor's or this player's own. */
function usable(entry, p, player) {
  const e = entryOf(entry);
  if (!e || validPick(e.choice, p.options.length) === null) return null;
  if (e.key !== keyOfQuestion(p)) return null;
  if (e.owner !== null && e.owner !== player) return null;
  return e;
}

/**
 * The picks a visitor (nobody signed in) may see as locked: { [gameId]: optionIndex }, from the visitor's own picks
 * (no owner) whose key matches the question as written now.
 */
export function visitorPicks(stored, predictions) {
  const out = {};
  for (const p of predictions) {
    const e = usable(stored?.[p.id], p, null);
    if (e) out[p.id] = e.choice;
  }
  return out;
}

/**
 * The picks to send again for `player`: an open question that the account does not hold, whose browser pick is
 * usable by this player. `held` is the account's picks { [gameId]: optionIndex }.
 * Returns [{ prediction, choice }].
 */
export function picksToSend({ stored, predictions, held, player, today }) {
  const out = [];
  for (const p of predictions) {
    if (validPick(held?.[p.id], p.options.length) !== null) continue;
    if (!isOpenNow(p, today)) continue; // a closed question refuses a pick
    const e = usable(stored?.[p.id], p, player);
    if (e) out.push({ prediction: p, choice: e.choice });
  }
  return out;
}

/**
 * What the browser keeps after sign-in, as the new stored map. When the account could not be read at the end (`sure`
 * false) nothing is dropped. Otherwise a pick stays only while its question is open and the account does not hold it:
 * - this player's usable picks (and a visitor's, which now belong to this player) are kept, tied to `player`;
 * - another account's picks that are still open are left exactly as they are, for that person;
 * - everything else (held by the account, closed, reworded, unreadable) is dropped.
 */
export function picksToKeep({ stored, predictions, held, player, today, sure }) {
  const next = {};
  for (const [id, raw] of Object.entries(stored ?? {})) {
    const p = predictions.find((x) => String(x.id) === id);
    const e = entryOf(raw);
    if (!sure) { if (e) next[id] = e.owner === null && player ? { ...e, owner: player } : e; continue; }
    if (!p || !e || e.key !== keyOfQuestion(p) || !isOpenNow(p, today)) continue;
    if (e.owner !== null && e.owner !== player) { next[id] = e; continue; }
    if (validPick(held?.[p.id], p.options.length) !== null) continue;
    next[id] = { ...e, owner: player };
  }
  return next;
}

/** Reads the stored map out of what localStorage returned (a JSON string or null): only objects survive. */
export function parseStored(text) {
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/**
 * Should a read of the account that started as number `seq` be applied, given the newest number already applied?
 * A reply that started earlier than one already used is ignored, so a slow old reply never replaces a newer one.
 */
export const isNewestRead = (seq, applied) => seq >= applied;
