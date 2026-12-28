## 2026-12-28 — Keep the nightly backup when the database is behind the schema file

Each night the Mini copies the live database. When a new feature added a table
and its SQL had not yet been run, the copy was perfectly good but the job threw
it away because that one table was missing, and the alarm stayed quiet for
about half a day because it only looked at how old the newest file was.

Now a complete copy is always kept, even when a table is missing. The run still
counts as failed and its message names every missing table and says the copy
was kept. The job also leaves a small note, `last-run.json`, after every run
(good or failed, never with the password), and the hourly backup check reads
it: if the last run failed it raises the alarm at once, and a good run clears
it. Copies that are cut off, empty or not ours are still thrown away.
Tests cover both halves, using a stand-in for the real dump tool.

Review then found two gaps, now closed. A failure that did not go through the
script's own failure path (for example the final rename of the copy) left the
old "ok" note standing, so the alarm stayed quiet. Now every run starts by
replacing the note with "did not finish", and any unexpected exit records a
failure. And if the note itself cannot be saved, the run says so, exits with an
error and removes the old note instead of hiding it. Two new tests cover those.
