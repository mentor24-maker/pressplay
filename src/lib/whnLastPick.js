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
