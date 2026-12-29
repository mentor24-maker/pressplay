/**
 * PressPlay Today — what happens once someone has registered (PP-132). Plain module, so it can be tested.
 * The answers a visitor gave join the new account, and are paid, by a POST to /api/my-picks. The game pages do that themselves
 * when a board is around them, but /register has none, so the form does it: otherwise "Register free to keep your points" kept nothing
 * until the player answered something else.
 * Everyone is told the sign-in changed at once (so a pick made in the next moments is sent as the player's, never refused as a visitor's),
 * and told again when the answers are in the account, so a round's points are looked at again. `post` returns the reply: a reply that is
 * not ok (a 503, which `fetch` does not throw on) or a throw is tried again a couple of times. A move that never works is left to the
 * game page's own sign-in check, which tries again.
 */
export async function afterRegistering({ post, announce, retries = 2, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  announce();
  for (let n = 0; n <= retries; n += 1) {
    try {
      const res = await post();
      if (res && res.ok) { announce(); return { moved: true }; }
    } catch { /* tried again below */ }
    if (n < retries) await wait(1500 * (n + 1));
  }
  return { moved: false };
}
