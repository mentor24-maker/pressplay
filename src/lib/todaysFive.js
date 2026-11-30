/**
 * Today's Five (PP-24): the check a day's picks must pass before they are
 * saved to the `todays_five` table. Pure: no database, no network, no clock
 * (the caller passes `now`), so the picking screen and its tests share it.
 */

/** Slots in a day: one story each. */
export const SLOTS = 5;
/** A pick must be published within this many hours before `now` (the ingester's own freshness window). */
export const PICK_MAX_AGE_HOURS = 48;

/**
 * Check one day's picks.
 * `picks` is a list of `{ slot, story_guid, published_at }`, where
 * `published_at` is the story's publication time (an ISO string, a Date, or
 * milliseconds). Returns `{ ok: true }` or `{ ok: false, problems: [...] }`,
 * each problem a plain sentence saying what is wrong.
 * A story exactly 48 hours old still counts, the same as the ingester's rule;
 * a story dated after `now` (an outlet's clock running ahead) is not refused.
 */
export function checkPicks(picks, now = Date.now()) {
  if (!Array.isArray(picks)) return { ok: false, problems: ["The picks are not a list."] };
  const problems = [];
  const nowMs = toMs(now);
  // Without a readable `now` the 48-hour rule cannot be checked: refuse rather than pass.
  if (!Number.isFinite(nowMs)) return { ok: false, problems: ["The current time is not readable, so the 48-hour rule cannot be checked."] };

  if (picks.length !== SLOTS) {
    problems.push(`Today's Five needs exactly ${SLOTS} picks; there ${picks.length === 1 ? "is 1" : `are ${picks.length}`}.`);
  }

  const slotCounts = new Map();
  for (const p of picks) {
    const slot = p?.slot;
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOTS) {
      problems.push(`Slot ${JSON.stringify(slot)} is not a slot: slots run from 1 to ${SLOTS}.`);
      continue;
    }
    slotCounts.set(slot, (slotCounts.get(slot) || 0) + 1);
  }
  for (const [slot, n] of [...slotCounts].sort((a, b) => a[0] - b[0])) {
    if (n > 1) problems.push(`Slot ${slot} is used ${n} times; each slot holds one story.`);
  }
  for (let slot = 1; slot <= SLOTS; slot++) {
    if (!slotCounts.has(slot)) problems.push(`Slot ${slot} has no story.`);
  }

  const guidCounts = new Map();
  for (const p of picks) {
    const guid = p?.story_guid;
    if (typeof guid !== "string" || !guid) {
      problems.push(`The pick in slot ${p?.slot} names no story.`);
      continue;
    }
    guidCounts.set(guid, (guidCounts.get(guid) || 0) + 1);
  }
  for (const [guid, n] of guidCounts) {
    if (n > 1) problems.push(`Story "${guid}" is picked ${n} times; a story may appear once a day.`);
  }

  const cutoff = nowMs - PICK_MAX_AGE_HOURS * 36e5;
  for (const p of picks) {
    if (typeof p?.story_guid !== "string" || !p.story_guid) continue; // already named above
    const at = toMs(p.published_at);
    if (!Number.isFinite(at)) {
      problems.push(`Story "${p.story_guid}" has no readable publication time.`);
    } else if (at < cutoff) {
      const hours = Math.floor((nowMs - at) / 36e5);
      problems.push(`Story "${p.story_guid}" was published ${hours} hours ago; picks must be from the last ${PICK_MAX_AGE_HOURS} hours.`);
    }
  }

  return problems.length ? { ok: false, problems } : { ok: true };
}

function toMs(t) {
  if (t instanceof Date) return t.getTime();
  if (typeof t === "number") return t;
  if (typeof t === "string" && t) return Date.parse(t);
  return NaN;
}
