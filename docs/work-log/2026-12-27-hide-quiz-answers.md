## 2026-12-27 — Anyone can read the quiz answers before playing: send them only after the player answers

Until now, the Daily News Quiz, Know Your City and Fact, Fiction, or Satire pages carried all five right answers in the page itself. Anyone who looked at the page source could read them before playing, which would make points and a leaderboard meaningless.

Now the pages send only the questions and the choices. When a player answers, the game shows "Checking your answer…" and the site replies with the right answer, the explanation and the story link for that one question. That works the same for signed-in and signed-out players, and it still happens on preview copies of the site and when the daily limit on visitor answers is reached, where nothing is saved. If the reply fails, the game says so and offers Retry with the same choice; it never shows right or wrong on a guess. Only registered players still get the "how everyone answered" figures.

The admin preview and the sample newspaper page work out their answers on their own, as before, and save nothing. The database rule that let anyone with the public key read published games is removed, so the answers cannot be read there either; the SQL for the live database is in the pull request and runs only after this code is live.

### Review fixes

Review found two gaps. First, Fact, Fiction, or Satire showed its headlines in an order worked out from the order they were saved in, and the drafter always saves the real ones first, so anyone could undo the shuffle and read the answers. The order now depends only on each headline's own text, so how it was saved no longer matters. Second, a player who opened a game that staff then unpublished or edited was stuck on a Retry that could never work. The game now says it has changed and offers to reload the page; Retry stays for every other failure.

### Review round 3 (27 December)

Two fixes. A player now finishes the quiz they started: if the page refreshes in the middle of a game (registering does this) and a newer quiz has come out, the answer shown can no longer be matched to the wrong question. Also, a test that checks the newest unusable round is skipped was put back.
