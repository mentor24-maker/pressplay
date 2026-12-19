## 2026-12-19 — Make the admin say when the database is behind the code

The admin Stories page broke because the live database never got a column added in an earlier change. The error said "column does not exist", which does not tell a non-programmer what to do. Now, when the Stories or Sources page fails because a column or table is missing, it adds one plain line: run `supabase/schema.sql` in Supabase's SQL editor, then reload. Any other error looks as before. The one-time database run itself is a step for Dane, listed in the pull request.
