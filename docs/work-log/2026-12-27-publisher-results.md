## 2026-12-27 — PressPlay cannot show a newspaper what a game does for its readers: count plays on the sample page and add a publisher results page (#PRNUM)

Nothing recorded that a game was played, so there was no engagement evidence to show an editor.

The sample newspaper page now counts, without an account, who opened it, started the quiz, finished it, and followed a link back into the story. A browser counts once a day for each, under a random number it keeps itself. No name, email, IP address or account is stored.

`/newspaper-demo/results` shows those real counts for the last 30 days, and separately an example month with invented figures, labelled beside the numbers. Both use one layout, so the example shows nothing PressPlay does not measure.

This adds a private table, `game_events`, which has to be created in the live database: until then nothing is counted, the page says the count can't be read, and the nightly backup fails because the schema file names a table the database lacks.
