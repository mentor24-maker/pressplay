## 2026-12-28 — Keep an encrypted copy of each backup off the Mini

Until now PressPlay's nightly database copy lived only on the Mini's disk. If the
live database and the Mini were ever lost together, player accounts, points and
games could not be rebuilt. Now, straight after the nightly copy is made, it is
scrambled with a password (kept in Doppler and in Dane's password manager) and
sent to a private GitHub repository of its own. The scrambling happens first, so
nothing readable ever leaves the Mini.

The run then downloads tonight's file, unscrambles it and compares it with the
copy on the Mini; only if they match are older uploads removed (the newest 14
stay). If there is no password, or GitHub does not confirm the repository is
private, or the upload fails, nothing is sent, the copy on the Mini stays, and
one plain line says why. A new hourly check, `npm run db-offsite:check`, raises
the alarm when the last run failed, when the newest good off-Mini copy is over 36
hours old, or when the password or repository was never set up.
`npm run db-offsite:fetch` brings a night's copy back, ready for the restore
check. The Backups part of `docs/OVERVIEW.md` has the steps for a new Mac.

Two one-off steps remain before the check can pass: a session creates the private
repository, and Dane saves the password in Doppler.

**Review fixes.** Two problems came up in review. First, the Mini's own backup
was only marked "good" after the off-Mini upload finished, so an upload that
stalled made a perfectly good copy look like "No copy was kept". The local
result is now written before the upload starts. Second, nothing limited how
long the GitHub call could take, so a stalled connection could hold the nightly
run open and block the next night's. Each call now has a time limit (10 minutes
by default) and, if it runs out, the step fails with one plain line. Tests cover
a hung upload and a stalled GitHub call.
