## 2026-12-27 — The game layer plan lets a player take someone else's name: add the database rule to its settings ticket (#97)

The review of the game layer plan found that its settings ticket only checked names on the page. A signed-in player can change their own name directly in the database, so they could still have taken another player's name on the leaderboard.

- The ticket now removes that access and has the database refuse a name already in use.
- It counts existing duplicate names first, because the rule cannot be added while there are any.
- It also stops sign-in using the start of an email address as a player's name.

Only the plan changed. The work itself is filed with Phase 2.
