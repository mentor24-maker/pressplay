## 2026-12-29 — Draft each newsroom's daily games separately

Every morning PressPlay drafts its daily games with AI. Until now all of that work belonged to one newsroom. If a second newsroom joined, it would have had no drafts of its own, or the first newsroom's drafts would have been counted as the second's.

Now each of the seven game drafters works for one named newsroom. It uses that newsroom's lessons, checks only that newsroom's games to see whether today's are already drafted, saves every game with that newsroom's name on it, and pays from that newsroom's own $10 a month. What Happens Next? also remembers "no decision" stories per newsroom. If one newsroom's run fails or hits its cap, the others carry on.

A morning run has about 300 seconds, so newsrooms cannot share one run. The timer's address now runs the first newsroom itself and sends one request to itself for each other newsroom, so each gets a full time limit. A newsroom whose run could not be started shows as failed in the run records instead of being skipped quietly. With one newsroom nothing extra is sent and the morning works exactly as before.

Draft Now drafts for the signed-in person's newsroom. The seven scripts accept `--newsroom <id>` and say which newsroom they used. Run records now carry a newsroom, and the dashboard's Game Drafters Today shows the signed-in admin's newsroom. Records from before belong to the first newsroom. The points catch-up, which works for the whole site, stays on the first newsroom.

The database file adds a `newsroom_id` column to `drafter_runs` and can be run twice without harm. New tests use two newsrooms for every drafter, and a check fails the build if a drafter saves a game without naming its newsroom.

One limit: every newsroom still drafts from the same stories PressPlay collects, which for local games are Denver-area outlets. A paper in another city needs its own news sources first, and no ticket covers that yet.
