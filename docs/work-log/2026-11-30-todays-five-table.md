## 2026-11-30 — Add a table for Today's Five picks to the database schema (#26)

PressPlay's homepage is meant to lead with "Today's Five", five stories an
editor picks each day. Until now the database had nowhere to keep those picks.

- **A new table, `todays_five`,** holds one story per slot, five slots a day,
  with who picked it and when. The database itself refuses a sixth slot and
  the same story twice in one day. Anyone may read it; only the server may
  write to it.
- **A picked story cannot disappear quietly.** If something tries to delete a
  story that is in a day's five, the database refuses with an error, rather
  than leaving an empty slot nobody notices.
- **A check for the picks.** Before a day's five are saved, a small piece of
  code checks them: exactly five, no story twice, each published in the last
  48 hours. It lists every problem in plain sentences.
- **The nightly tidy-up leaves picks alone.** Stories older than 14 days are
  still deleted, except any that were picked for Today's Five. If the tidy-up
  cannot read the picks, it deletes nothing that run and says so.

The picking screen itself is the next step; this gives it a safe place to
save to.

**Second round (same day):** while this waited for review, another change
(#25, about stories dated in the future) landed first and touched the same
line of a test file. Both changes are kept; nothing else needed to change,
and every check passes again.
