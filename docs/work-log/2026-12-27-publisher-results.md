## 2026-12-27 — PressPlay cannot show a newspaper what a game does for its readers: count plays on the sample page and add a publisher results page (#87)

Nothing recorded that a game was played, so there was no engagement evidence to show an editor.

The sample newspaper page now counts, without an account, who opened it, started the quiz, finished it, and followed a link back into the story. A browser counts once a day for each, under a random number it keeps itself. No name, email, IP address or account is stored.

`/newspaper-demo/results` shows those real counts for the last 30 days, and separately an example month with invented figures, labelled beside the numbers. Both use one layout, so the example shows nothing PressPlay does not measure.

This adds a private table, `game_events`, which has to be created in the live database: until then nothing is counted, the page says the count can't be read, and the nightly backup fails because the schema file names a table the database lacks.

After review: the daily limit of 1,000 counts now holds even when many visits arrive at the same instant. Before, each visit checked the day's count and saved in two steps, so a burst could slip past; now the database does both as one step, through a small function, `save_game_event`, that only the server can call. Tested with 200 simultaneous visits on a real Postgres starting at 990: exactly 1,000 were kept. The results page also no longer shows "Finished 1, of 0 players": finishing or following the link only counts for someone whose start is also in the 30 days. The database change now creates that function as well as the table.
