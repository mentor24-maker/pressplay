## 2026-12-28 — Merged database changes can go unrun on the live site unnoticed: compare its tables with the schema file and raise an alarm

When the points tables were added on 27 December, the setup file changed but nobody
ran it on the live database, and nothing said so for about half a day. The nightly
backup noticed, but its alarm only fires once the newest copy is a day and a half old.

There is now a check, `npm run --silent db-schema:check`. It reads the names of every
table, column and function that `supabase/schema.sql` creates, asks the live database
which of those names exist, and prints one short line. If everything is there it says
so with the counts. If something is missing it names the first few (a missing table is
named once, not once per column) and says to run `supabase/schema.sql` in Supabase's
SQL editor. If it cannot reach the database it says "Could not check the live
database" and why, and never claims all is well.

It runs every hour through Spirality's application checks (a second entry, `db-schema`,
next to `db-backup`), so Dane is alarmed within about an hour of a merge that was not
run. It only reads: a read-only session, names only, no player data, and it never runs
the setup file. It uses the sign-in the nightly backup already uses; the password is
never printed or put on a command line. `--schema <file>` compares against another file,
and `scripts/sample/schema-missing-table.txt` shows what an alarm looks like without
touching anything.

### Review round 1 fixes (28 December 2026)

The reviewer found the check could leak the database's numeric address into the alarm line, cut off the reason for a failure, and in two odd cases say "all there" when something was missing. All five points are fixed: the failure line now drops psql's opening and any numeric address (IPv4 or IPv6) and keeps the reason; every "add column" in one statement is read; a quoted name with an apostrophe no longer hides the next table; function bodies tagged with a digit are skipped; and the project now tells the launch card that only `supabase/` holds database files, so the sample file never asks Dane to run it. The all-clear line now says "every table, column and function name", which is exactly what is compared.
