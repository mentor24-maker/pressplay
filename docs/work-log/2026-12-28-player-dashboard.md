## 2026-12-28 — A player has nowhere to see their progress: add a dashboard

Until now a player could earn points but had nowhere to see them. There is now a
page, `/dashboard`, that opens when a signed-in player clicks their name at the
top of any page.

It shows their total points, their level with a bar toward the next one, their
current and longest streak, which of today's four games they have played, the
predictions still waiting for a result, and their last five answers. A brand-new
player sees a welcome that says what to play first instead of a row of zeros.
Someone signed out is sent to sign-in and brought back. A staff account that has
no player profile gets a plain message. If the numbers cannot be read, the page
says so and offers Retry; it never shows zeros in their place.

The page only ever reads the signed-in player's own rows and takes nothing from
the address, so nobody can look at another player's numbers. It is never cached.

The highest level a player has reached is now saved. Whenever points are added
(playing, the nightly catch-up, a recorded or corrected prediction result) the
saved level is raised if the total has reached a higher one. It can only go up:
taking points back, or changing the ladder later, never takes a level away.

The streak uses the very same days the seven-day streak bonus counts, so the
dashboard and the bonus cannot disagree. The addresses `/dashboard`,
`/leaderboard` and `/how-points-work` are now reserved so a page built in the
admin cannot take them. Nothing changes in the live database and nothing is
worth a different number of points.

Review round 1 fixes: a player with no answers and no points now sees only the
welcome, with no cards of zeros. "Today's games" reads each kind of game on its own,
so many newer games of one kind can no longer hide a live game of another. The
streak note only says "play today to keep it going" when you have not played today.
A prediction that staff retired before recording its result is no longer listed as
waiting, since it could never get one. And the highest level is now saved even when
a payment fails part way, and on a re-run that pays nobody new, so a later correction
cannot make a player lose a level they had reached.
