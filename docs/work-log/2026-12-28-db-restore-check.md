## 2026-12-28 — Keep a backup off the Mini and prove a restore works

Until now the Mini made a database copy every night, but nobody had ever checked that a copy could actually be loaded back. A backup you have never restored is a hope, not a backup.

This first slice adds a daily proof. A new command, `npm run db-restore:check`, takes the newest copy, starts a temporary private database on the Mini (reachable only from the Mini itself, with no network port), loads the copy into it, and counts the rows of every game table and of the sign-in table. Each count must equal what the copy itself says it holds. It prints one line, `Database restore ok:` or `Database restore FAILED:` with the reason, and then deletes the temporary database, even if the run fails or is interrupted. It never touches the live database, needs no password and never prints a row.

Spirality now runs it once a day as the `db-restore` check and raises an alarm if it fails. The first real run, on the 27 December copy, loaded 17 tables and 9,962 rows with every count matching. The second slice (PP-125) will keep an encrypted copy off the Mini.
