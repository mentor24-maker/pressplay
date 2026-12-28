/**
 * The check of who is playing What Happens Next? (PP-108): read the server, move this browser's earlier picks to the
 * account, read again. One function, so the check on arrival, the check when someone signs in and the check after a
 * pick was refused because the sign-in changed all take the same steps.
 *
 * `refresh()` returns { state: "in" | "out" | "unavailable", player? }; `claim()` returns true when the picks joined the
 * account; `isCurrent()` is false once a newer check has started.
 * Returns one of:
 * - { stale: true }: a newer check took over; change nothing.
 * - { someoneElse: true }: a different player turned up between the two reads; their own check follows.
 * - { joinFailed: true, found }: the picks could not join the account yet.
 * - { found }: the last good read.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
export async function checkSequence({ refresh, claim, isCurrent }) {
  const first = await refresh();
  if (!isCurrent()) return { stale: true };
  if (first.state !== "in" || !first.player) return { found: first };
  const joined = await claim();
  if (!isCurrent()) return { stale: true };
  if (!joined) return { joinFailed: true, found: first };
  const again = await refresh();
  if (!isCurrent()) return { stale: true };
  if (again.state === "in" && again.player !== first.player) return { someoneElse: true };
  return { found: again.state === "unavailable" ? first : again };
}
