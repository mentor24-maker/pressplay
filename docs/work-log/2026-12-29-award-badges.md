## 2026-12-29 — Milestones go unmarked: award badges and show them on the dashboard

Players now earn badges for real achievements, and can see how close the next one is.

- After a player's points are saved (live play, a recorded prediction result, and the daily catch-up) the site checks the eight starting badges and gives any whose target is reached: First Round, Perfect Round, Seven-Day and Thirty-Day Streak, Called It, Oracle, Local Expert and Satire Spotter. A badge is given at exactly its target, once, and is never taken away, even if a prediction result is later corrected or a game is retired.
- The dashboard has a Badges section: earned badges with their dates, and progress on the rest, such as "32 of 50". A retired badge is shown only to people who already hold it.
- At the end of a round, a newly earned badge is announced beside the points, once per browser.
- The daily catch-up gives badges earned before this existed, and its line on the admin page now says how many it gave ("report only" says how many it would give and writes nothing).
- Each badge has a picture drawn for PressPlay, with text a screen reader can read.

Choices made: a badge for one game counts only awards whose game still exists (a deleted game's awards cannot be tied to a game); a round finished while its rule was switched off has no ledger row, so it is not counted. A failed badge check is logged and never touches an answer or points. There is no database change.

### After review

The "Still to earn" bars on the dashboard were drawing as two stray lines because the bar had no block display; it does now. And a badge saved a moment after the points was never announced, because the end-of-round screen stopped looking once the points were paid. It now looks three more times (a few seconds) after the points are paid, then stops, so a slightly late badge is shown. A test covers both the late badge and the looking ending.
