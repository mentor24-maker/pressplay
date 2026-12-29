/**
 * PressPlay Today — what happens once someone has registered (PP-132). Plain module, so it can be tested.
 * The answers a visitor gave join the new account, and are paid, by a POST to /api/my-picks. The game pages do that themselves
 * when a board is around them, but /register has none, so the form does it: otherwise "Register free to keep your points" kept nothing
 * until the player answered something else. Only after that is everyone told the sign-in changed, so a round's points are looked at
 * again once the answers are in the account. A failed move never blocks the sign-in message: the next sign-in check tries again.
 */
export async function afterRegistering({ post, announce }) {
  try { await post(); } catch { /* the game page's own sign-in check moves them if this did not */ }
  announce();
}
