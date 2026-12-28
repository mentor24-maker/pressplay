## 2026-12-27 — PressPlay has nowhere to keep points: add the points ledger and the rules, levels and badges it runs on

PressPlay now has a place to keep points, but nothing gives out points yet.

What was added, in the database:

- **A ledger** (`point_events`). Every award is one row: who, how many points, for what rule, which game, which day. A correction is a new row, so points can be negative. Each row has a unique key, so sending the same award twice (or two copies at once) keeps it once. Deleting a game keeps what it paid out; deleting a player deletes theirs.
- **Rules, levels and badges** (`game_rules`, `game_levels`, `game_badges`, `player_badges`), already filled with the starting values from the game layer plan. Staff changes are safe: running the file again only adds what is missing.
- **Two new fields on each player** (`leaderboard_hidden`, `top_level`) that a player cannot change themselves.
- **One closed door:** a signed-in player could add their own row to the old `plays` table, points and all. That permission is gone. Reading their own rows still works.

All five tables, and the function that saves awards, are for the server only: the public and signed-in keys are refused.

In the code, `src/lib/points.js` reads the rules (a failed read is an error, never a made-up number) and saves a list of awards. Why it matters: every later piece (awarding, the dashboard, the leaderboard) reads from this one trustworthy record.
