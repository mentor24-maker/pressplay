## 2026-12-28 — Players cannot choose how they appear: add a settings page

Players now have a Settings page (linked from their dashboard) where they can change the name other people see and choose whether to be on the leaderboard when it arrives.

- **One name rule everywhere.** Registering and settings use the same check. A name cannot look like an email address, and it cannot match another player's name, even in different capitals or with extra spaces.
- **Names can only be saved by the website's server.** Until now a signed-in player could change their own name straight in the database, which skipped every check. That door is closed, and the database itself now refuses two players with the same name, so two people saving the same name in the same second still leaves just one owner.
- **No more email in names.** If a player has no saved name, sign-in gives them a free neutral one such as "Player 4821", and the header shows a steady "Player NNNN" instead of the start of their email.
- **One database step is needed after the merge.** Dane runs `supabase/schema.sql` once; it is safe to run again. Until then the page works, but the old loophole and the same-moment protection are still open.
