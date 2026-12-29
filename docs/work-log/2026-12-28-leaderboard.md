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

Review sent it back for three fixes, now made: a player who left the board is always told so, even in a week with no
points (before, they were told to "play a round to get on it", which would not help); a staff member who also has a
player profile now gets the invitation instead of the board and a false message; and a tie is now won by whoever earned
their points on the earlier day, so a late payment no longer loses a tie it should win. A test covers each.

Review follow-up: when two players tied, the tie-break could use a save time from an older day's award (a late payment for an earlier day). It now uses the save time of the player's newest-day award, so the player who really reached the total first stays first.
