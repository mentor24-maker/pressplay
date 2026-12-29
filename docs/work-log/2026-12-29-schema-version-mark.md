## 2026-12-29 — Make the database check notice changed access rules and functions

The hourly database check used to compare only names: the tables, columns and
functions in `supabase/schema.sql` against the live database. A change that
adds no name, such as a new access rule, a function that does something
different, or a reworded message inside quotes, looked the same to it, so it
could not raise an alarm.

The file now ends with a version mark: a short code worked out from everything
in it, saved in a small private table, `schema_mark`, by the file's very last
statement. A run that stops part-way never saves it. The check now compares the
live code with the file's, after the names, and says in one plain line when the
live database was set up from a different version, or has no mark yet. Both say
to run `supabase/schema.sql` in Supabase's SQL editor.

Rewording a comment or changing blank space outside quotes and function bodies
does not change the code. After any other edit, `node scripts/db_schema_mark.mjs`
refreshes it, and `npm run verify` fails with that command if it was forgotten.
`scripts/sample/schema-old-mark.txt` shows the new alarm without changing anything.

This corrects what the earlier entry, `2026-12-28-remove-sqlpaths.md`, says the check
does: it raised an alarm only for a missing name, not for any database change
that was not run. That entry is left as it was, because it belongs to its own pull request.

The check still only reads, and still cannot see a change made by hand in Supabase
without the file.

After review: the refresh command now always moves the version mark to the very end of the file and keeps only one mark line, so adding SQL below it, or merging two branches that both touched it, is fixed by one run of the command. A file with two mark lines is now reported as a problem.
