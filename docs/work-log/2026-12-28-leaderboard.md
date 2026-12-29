## 2026-12-28 — Players cannot see how they compare: add a leaderboard

Players now have a leaderboard at `/leaderboard`. A registered player sees the top 50 for this week, this month or all
time, for all games or one game, and their own place if they are lower. The top five this week also show on their
dashboard, and there is a Leaderboard link in the site menu.

Why it matters: points mean more when you can see how you compare. The page is only for registered players. Anyone
else gets an invitation to register and no names or scores at all, not even hidden in the page source. Players who left
in settings, staff and blocked accounts never appear, and the places have no gaps. A player who left still sees their
own total, with a note that they are hidden.

The counting is done by one new database function, so it stays correct with more than 1,000 awards, and only the site's
own server key can use it. **The live database needs `supabase/schema.sql` run once after merging;** until then the
leaderboard says it could not be read and offers Retry, and the rest of the site works as before.
