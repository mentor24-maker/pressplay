/**
 * What the results panel does with the last pick when the player changes (What Happens Next?, PP-108).
 *
 * The panel remembers the last pick so it can show how everyone answered. When someone registers or signs in it asks
 * again, and the pick must never be filed under the wrong person. Every pick carries `expect`: "" for a visitor's pick,
 * the player's id for a signed-in player's, and absent for games that do not use it (the quizzes).
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */

/**
 * What to do with `entry` once somebody is signed in:
 * - "none": nothing was answered yet.
 * - "join-first": a visitor's pick. Their picks must join the account first; then ask as the player who signed in.
 * - "resend": ask as before. A pick that carries a player's id is refused by the server (and saved nowhere) when a
 *   different person is signed in, which the panel shows as a cleared panel, never as "Loading…".
 */
export function lastPickPlan(entry) {
  if (!entry) return "none";
  if (entry.expect === "") return "join-first";
  return "resend";
}

/** The same pick, now asked for as `player` (the id the server gave when the picks joined the account). */
export function asPlayer(entry, player) {
  return { ...entry, expect: player };
}

/**
 * Does the results panel keep a What Happens Next? pick after the server's reply (`data`, or null when none came)?
 * The panel may ask again (Retry, or after a sign-in) only about a pick the server holds. A pick whose save failed, or was
 * refused because the question was full, is forgotten: the game has said it was not saved, so the panel must never send it
 * later over whatever the player chose since. Quiz answers (no `expect`) keep their Retry.
 */
export function panelKeeps(entry, data) {
  if (!entry || typeof entry.expect !== "string") return true;
  return !!data && !data.full;
}

/** Does `entry` (the panel's last pick) belong to game `gameId` and need forgetting? Only a What Happens Next? pick can be forgotten this way. */
export function isForgettable(entry, gameId) {
  return !!entry && typeof entry.expect === "string" && entry.gameId === gameId;
}
