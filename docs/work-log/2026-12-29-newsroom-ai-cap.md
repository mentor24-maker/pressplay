## 2026-12-29 — Give each newsroom its own monthly AI spending cap

Until now PressPlay had one $10-a-month AI budget for everyone. If a second newsroom joined, it could use up the first one's money, or the other way round.

Now every AI call is recorded against one newsroom, and each newsroom gets its own $10 a month. When one newsroom hits its cap, the others carry on. A lesson update counts toward the newsroom whose lessons it is. The daily games and the shared fact sheets still count toward the first newsroom (separate daily games come later, in PP-137), so with one newsroom the most the AI can cost is still $10.

Leaving the newsroom out of a booking or a total is now an error, never a quiet "newsroom 1", so a mistake shows up at once instead of charging the wrong paper. The database file adds a `newsroom_id` column to the spending table; everything recorded before belongs to the first newsroom, so its total this month does not change. On the dashboard, AI Spend This Month shows only the signed-in admin's own newsroom.

New tests show two newsrooms side by side: one at its cap makes no call while the other's goes ahead, and spending by one never moves the other's total.

### Review fix (29 December)

Review found that the hand-run `npm run fact-sheets:due` command still asked for this month's spending without naming a newsroom, which is now an error, so it always failed. It now asks for the first newsroom. A new test checks every spending call in `src/` and `scripts/`, so a missed one fails the build. The admin dashboard also shows the "run the database file" hint, not a raw column error, when the new column is missing.
