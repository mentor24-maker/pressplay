## 2026-12-28 — Players cannot choose how they appear: add a settings page

Players now have a Settings page (linked from their dashboard) where they can change the name other people see and choose whether to be on the leaderboard when it arrives.

- **One name rule everywhere.** Registering and settings use the same check. A name cannot look like an email address, and it cannot match another player's name, even in different capitals or with extra spaces.
- **Names can only be saved by the website's server.** Until now a signed-in player could change their own name straight in the database, which skipped every check. That door is closed, and the database itself now refuses two players with the same name, so two people saving the same name in the same second still leaves just one owner.
- **No more email in names.** If a player has no saved name, sign-in gives them a free neutral one such as "Player 4821", and the header shows a steady "Player NNNN" instead of the start of their email.
- **One database step is needed after the merge.** Dane runs `supabase/schema.sql` once; it is safe to run again. Until then the page works, but the old loophole and the same-moment protection are still open.

### Review fixes

The reviewer found four faults in the name check, and all four are fixed:

- A free name with a `*` in it (such as "Samantha*") was refused as taken, because the database's web API reads `*` as "anything". The check now asks for a loose match and then compares the real names itself.
- A name could hide an invisible character (a zero-width space, say) to look like someone else's, or be made of nothing but invisible characters. Those characters are now removed before any check.
- Trying names that were taken used up a new reader's five sign-ups in ten minutes. An attempt now counts only once the name is known to be free.
- Signing in could replace a name the player had chosen if one read of their profile failed. A failed read now leaves the name alone.

The duplicate-name stop in the schema file now also lists the account ids, so whoever fixes them can find them.

### Second round of fixes

Review found the database file stopped with an error every time it ran, so the new name rules would never have switched on. A word in it meant two things at once; it is renamed, and the file now runs twice on a scratch database with no error (and still stops, listing the account ids, when two players share a name).

Three smaller faults went too. Twelve sign-ups sent at the same moment all got through a limit of five, because the attempt was counted only after a wait; it is now counted straight away and given back if the name is taken. A failed name check at sign-in no longer swaps the name someone registered with for "Player 1234". And more invisible characters are now removed from names, and an accented letter typed two ways counts as one name.
