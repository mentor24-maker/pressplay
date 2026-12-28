## 2026-12-27 — Anyone can read the quiz answers before playing: send them only after the player answers

Until now, the Daily News Quiz, Know Your City and Fact, Fiction, or Satire pages carried all five right answers in the page itself. Anyone who looked at the page source could read them before playing, which would make points and a leaderboard meaningless.

Now the pages send only the questions and the choices. When a player answers, the game shows "Checking your answer…" and the site replies with the right answer, the explanation and the story link for that one question. That works the same for signed-in and signed-out players, and it still happens on preview copies of the site and when the daily limit on visitor answers is reached, where nothing is saved. If the reply fails, the game says so and offers Retry with the same choice; it never shows right or wrong on a guess. Only registered players still get the "how everyone answered" figures.

The admin preview and the sample newspaper page work out their answers on their own, as before, and save nothing. The database rule that let anyone with the public key read published games is removed, so the answers cannot be read there either; the SQL for the live database is in the pull request and runs only after this code is live.
