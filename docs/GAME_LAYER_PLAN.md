# The PressPlay game layer: full plan

Written 27 December 2026. Status: **approved by Dane the same day. Phase 1 is
live: PP-105 to PP-109 are tickets 1 to 5 below. Phase 2 is filed (the tickets
tagged `game-layer`); PP-128, the dashboard, is ticket 6. Phases 3 and 4 are
not filed.**

## Dane's words

```
Alright, now that we're recording responses to the game, it's time to start fleshing that out into the game layer. Again, look to Normie as a model and develop a game layer, including a dashboard for the players, including leaderboard, and the back-end manager for the game. This obviously an epic series, so please develop the full plan.
```

## What we are building

A registered player earns points for playing, climbs levels, keeps a daily
streak, collects badges and sees where they stand against other players. Staff
set the rules from the admin area, without a code change.

Three parts, as in Normie:

| Part | Who it is for | What it holds |
| --- | --- | --- |
| Points engine | nobody sees it directly | what each answer earned, and why |
| Player area | registered players | dashboard, points, history, leaderboard, badges, settings |
| Game Manager | admins | scoring, levels, badges, player corrections, reports |

## What is true today

Checked in the code on `main` (be2a93d) and on the live site, 27 December 2026.

- **Answers are saved.** `game_answers` exists in the live database and is
  closed to the public. It keeps one row per person per question: the choice,
  not whether it was right and not any points.
- **The right answers can be read before playing.** The Daily News Quiz, Know
  Your City and Fact, Fiction, or Satire pages each carried all five right
  answers in the page source. `publicQuiz` and `publicRound` send `answer` to
  the browser. The database also lets anyone read a published game's whole
  `payload` ("published games are public" in `supabase/schema.sql`).
- **What Happens Next? points are not real yet.** They are worked out in the
  browser and kept there (`WhatHappensNextGame.jsx`), so they vanish with the
  browser's data and nobody else can see them.
- **Unused tables from the first design are still there**: `plays`,
  `predictions`, `prediction_picks`, and `points`, `streak` and `last_played`
  on `profiles`. The rules on `plays` let a signed-in player insert their own
  row, points included. Nothing reads it for a score, and nothing here should.
- **The Players admin page** lists, blocks and removes players. It shows
  nothing about their play.

## What we take from Normie, and what we change

| Normie | PressPlay | Why |
| --- | --- | --- |
| Portal: dashboard, points, my polls, leaderboard, preferences | Same set | It is the model |
| Game manager: scoring, levels, level-up, rewards, interstitials | Same idea, fewer screens | See the next two rows |
| Three nested tracks (grades, classes, levels), advanced by number of polls | One ladder of levels, advanced by points | One ladder can be explained to a player in a sentence, and set up on one screen |
| A scoring rule is found by its name, with a built-in fallback | Each rule has a fixed key; its name is only a label | In Normie, renaming a rule quietly puts it back to its built-in value |
| Totals are rebuilt by reading every answer on each visit | A points ledger (below) | Stays fast, and shows why each point was given |
| Points for answering | Points mostly for being right | The business plan: "PressPlay should not reward raw activity alone" |
| Badges and visual discs by tier | Badges for named achievements | A quiz has achievements a poll does not |
| Reminders and messages between polls | Later, Phase 4 | Useful once there is a streak to protect |
| $NORMIE token, wallets | Left out | The strategy document drops token language |
| Rewards bought with points | Left out until a lawyer has looked | Points with prizes sit near contest law (`docs/TOP_3_GAMES.md`) |

## How it works

### The points ledger

One new private table, `point_events`. A row is one award: who, how many
points, for what, in which game, on which Mountain-time day. A total is the sum
of a player's rows.

- **Nothing is edited or deleted.** A correction is a new row, for example
  minus 20 when a prediction's result was recorded wrongly.
- **An award cannot be given twice.** Each row carries a unique key such as
  `correct:<game>:<question>:<player>`.
- **The saved answers are the source of truth.** An award missed because
  something failed can be worked out again. A daily catch-up does that.
- **Changing a rule changes future awards only.** Each row keeps the points it
  was given.
- **Retiring or deleting a game does not take points away.** The ledger does
  not cascade from `games`. (Removing a player does remove their rows.)

### Starting rules

All of these can be changed in the Game Manager.

| Rule key | Earned when | Points |
| --- | --- | --- |
| `correct_answer` | A right answer in a quiz or a Fact, Fiction, or Satire round | 10 |
| `finish_round` | Every question in a round is answered | 5 |
| `perfect_round` | Every answer in a round is right | 20 |
| `correct_prediction` | A What Happens Next? pick matches the recorded result | 20 |
| `streak_week` | Every seventh day in a row | 25 |

What Happens Next? pays 10 today and says so on its page. The page will show
whatever the rule says.

- **The first answer counts.** Playing again is for fun.
- **Only the current round pays.** A quiz pays while it is the newest one of
  its kind and for 24 hours after a newer one replaces it. Otherwise someone
  could work through every old quiz for points.
- **Points are for registered players.** Answers given before registering join
  the account, as they do now, and are paid then.

### Streak

A day counts when the player finishes at least one round or locks at least one
prediction, in Mountain time. Missing a whole day resets it. The dashboard also
shows the longest streak.

### Levels (starting ladder)

| Level | Name | From |
| --- | --- | --- |
| 1 | Newcomer | 0 |
| 2 | Headline Reader | 50 |
| 3 | Page Turner | 200 |
| 4 | Regular | 500 |
| 5 | Fact Finder | 1,000 |
| 6 | Local Expert | 2,000 |
| 7 | News Hound | 4,000 |
| 8 | Front Page Regular | 7,500 |

A perfect day on the three quiz-style games is worth roughly 225 points, so an
average player reaches level 4 in about a week. That is an estimate from the
rules, not measured. A level is never lost through a rule or ladder change:
the highest level reached is kept.

### Badges (starting set)

First Round, Perfect Round, Seven-Day Streak, Thirty-Day Streak, Called It
(first correct prediction), Oracle (10 correct predictions), Local Expert (50
right in Know Your City), Satire Spotter (50 right in Fact, Fiction, or
Satire). A badge is a measure and a target, so staff can add one by choosing
from a fixed list of measures.

### Leaderboard

- **This week** first (Monday to Sunday, Mountain time), then **This month**
  and **All time**. A weekly start gives a new player a chance.
- One board for all games, with a filter for each game.
- The top 50, plus the player's own row and place when they are lower.
- Ties go to whoever reached the total first.
- It shows display names only. It never falls back to an email address, which
  the site header does today when a name is missing.
- Any player can leave the board in their settings. An admin can take someone
  off. Staff and blocked players are never on it.

### How far the scores can be trusted

After Phase 1 a player cannot read the answers in advance or invent points.
Someone can still play once without an account, note the answers, and play again
under a new one. That is acceptable for points with no prizes. It is another
reason not to attach prizes yet.

## The tickets

Eighteen, in four phases. Each is one pull request. Every ticket gets the tag
`game-layer`. Risk is the damage if it goes wrong.

Many of them change `supabase/schema.sql`, the admin menu or
`docs/OVERVIEW.md`, so they run in order, except that 9 goes before 8. PP-97 and PP-98 are already in line
for the same files and go first.

**The live database changes six times**: tickets 1, 2, 8, 9, 16 and 18. Each needs
its SQL run there around the merge, and each of those pull requests prints the
exact SQL. For the two that add tables (2 and 18), the nightly backup fails
until it is run, because the schema file names a table the database lacks.

### Phase 1: points that can be trusted

**1. Anyone can read the quiz answers before playing: send them only after the player answers**
- The page gets questions and options. `/api/answers` replies with the right
  answer, the explanation and the story link once the answer is saved.
- Works signed out, on preview copies, and when the day's limit for visitors
  is reached. If the reply fails, the game says so and offers Retry; it never
  guesses.
- The public can no longer read `games` directly. The site itself reads it with
  the server's key, so nothing visible changes.
- The admin preview and the sample newspaper page keep working without saving.
- Done when: the page source of all three games holds no answer, explanation or
  source link before play, and the public key is refused on `games`.
- Files: `src/lib/knowYourCity.js`, `dailyNewsQuiz.js`, `factFictionSatire.js`,
  `gameAnswers.js`, `gamePreview.js`, `src/app/api/answers/route.js`, the two
  game components, `PlayBoard.jsx`, `supabase/schema.sql` (one policy).
- Risk: medium. It touches every game page.

**2. PressPlay has nowhere to keep points: add the points ledger and the rules, levels and badges it runs on**
- Tables `point_events`, `game_rules`, `game_levels`, `game_badges` and
  `player_badges`, all private, filled with the starting values above.
- One database function that saves a batch of awards and ignores any already
  given.
- `leaderboard_hidden` and `top_level` on `profiles`. Players cannot write
  either one directly.
- Removes the rule that lets a player insert their own `plays` row. The unused
  tables stay; deleting them is a separate decision.
- Done when: the same batch sent twice adds its points once, and the public and
  signed-in keys can read and write none of the new tables.
- Files: `supabase/schema.sql`, new `src/lib/points.js` and its test.
- Risk: medium. Live database change; adds only, apart from the one rule.

**3. Players earn nothing for a quiz: award points for right answers, finished rounds and perfect rounds**
- Runs after each saved answer, and when earlier answers join a new account.
- A failed award never loses the answer or stops the game. It is logged and
  left for the catch-up.
- Done when: a perfect five-question round gives 75 points once, playing again
  gives none, and an old quiz gives none.
- Files: `src/lib/points.js`, `src/lib/gameAnswers.js`,
  `src/app/api/answers/route.js`.
- Risk: medium.

**4. What Happens Next? points live in one browser: award them to the account when staff record the result**
- Recording a result pays every registered player who picked it. Correcting a
  result takes back the wrong awards and pays the right ones.
- The page shows a signed-in player's saved picks and points. A visitor keeps
  today's browser version.
- The admin message says how many players were paid. If paying fails, it says
  the result was saved and the points were not.
- Files: `src/lib/adminGames.js`, `src/app/admin/games/actions.js`,
  `src/lib/whatHappensNext.js`, `WhatHappensNextGame.jsx`,
  `src/lib/points.js`.
- Risk: medium.

**5. Answers given before points existed earn nothing: add a daily catch-up that pays what was missed**
- Works from the saved answers, so its first run also pays everyone who has
  played since recording began.
- A report-only mode prints what it would pay. That output goes in the pull
  request before the first real run.
- Shows its last run on the admin dashboard, beside the drafters.
- Done when: a second run pays nothing.
- Files: new `src/app/api/cron/points/route.js`, new `scripts/points.mjs`,
  `src/lib/points.js`, `vercel.json`, `src/app/admin/page.jsx`.
- Risk: medium. It writes many rows, but cannot pay twice.

### Phase 2: what players see

**6. A player has nowhere to see their progress: add a dashboard**
- `/dashboard`, opened by the player's name in the header. Signed out, it goes
  to sign-in and back.
- Points, level with a bar to the next one, streak, today's games marked played
  or not, predictions waiting for a result, and the last five answers.
- A new player sees what to do first, not a row of zeros.
- Files: new `src/app/dashboard/page.jsx` and `layout.jsx`, new
  `src/lib/playerProgress.js`, `PlayerNav.jsx`, `src/lib/sitePages.js`
  (reserve the new addresses), `globals.css`.
- Risk: low.

**7. Players cannot see where their points came from: add Points and My Answers pages**
- Points: the total split by rule and by game, then each award by day.
- My Answers: every question, the player's answer, the right answer, and the
  story link.
- A public **How Points Work** page that reads the live rules and says plainly
  that points have no cash value and win no prizes.
- Files: new pages under `src/app/dashboard/`, new
  `src/app/how-points-work/page.jsx`, `playerProgress.js`.
- Risk: low.

**8. Players cannot see how they compare: add a leaderboard**
- As described under Leaderboard, at `/leaderboard`, with the top five on the
  dashboard and a link in the site menu.
- A database function does the counting, so it stays fast and does not stop at
  1,000 rows.
- Someone not registered sees an invitation to register, like the results
  panel.
- Files: `supabase/schema.sql`, new `src/lib/leaderboard.js`, new
  `src/app/leaderboard/page.jsx`, the dashboard, `SiteHeader.jsx`.
- Risk: medium. Live database change, and it shows players' names to others.

**9. Players cannot choose how they appear: add a settings page**
- Change the display name and leave or rejoin the leaderboard.
- Refuses a name that looks like an email address, and one already in use, so
  nobody can pose as another player.
- **The database enforces this too.** Today a signed-in player can change their
  own `display_name` straight in the database (`grant update (display_name)` in
  `supabase/schema.sql`), which would get around a check on the page. That
  access is removed, so names are saved only by the server, and a unique rule
  that ignores capitals and outer spaces refuses a name already in use, even
  when two people save it at the same moment.
- Existing duplicate names are counted first, because the unique rule cannot be
  added while there are any. If there are some, Dane decides how they change.
- Sign-in fills a missing name with the start of the player's email
  (`src/app/login/actions.js`). It uses a neutral name that is free instead, so
  no part of an email reaches the leaderboard.
- Built **before** ticket 8, so the way out exists before anyone is shown.
- Done when: a player's own key cannot change any name, a taken name is refused
  in different capitals, and registering, signing in and settings all still
  save a name.
- Files: `supabase/schema.sql`, new `src/app/dashboard/settings/`,
  `src/lib/playerAuth.js`, `src/app/register/actions.js`,
  `src/app/login/actions.js`.
- Risk: medium. Live database change, and a fault could stop people registering.

**10. Points arrive silently: show them as the player earns them**
- "+10" beside a right answer, the round's total at the end, and a clear moment
  for a new level, with movement turned off for people who ask for less.
- A visitor sees what the round would have earned and an invitation to keep it.
- Files: the game components, `PlayBoard.jsx`, `/api/answers`, `globals.css`.
- Risk: low.

**11. Milestones go unmarked: award badges and show them on the dashboard**
- Checked after each award and by the daily catch-up. Shows earned badges and
  progress on the rest.
- A badge once earned is kept.
- Files: new `src/lib/badges.js`, `points.js`, the dashboard.
- Risk: low.

### Phase 3: the Game Manager

Admins only. Editors keep Games, as now.

**12. Changing what a play is worth needs a programmer: add a Game Manager with a Scoring page**
- `/admin/game-manager`, with a menu link. Change each rule's points and label,
  or switch it off. Says that a change affects future plays only.
- Records who changed a rule and when (columns added in ticket 2).
- Files: new pages and actions there, `AdminMenu.jsx`, `staffRole.js`,
  `docs/ALPHIRE_UX.md`.
- Risk: medium. A mistake here changes everyone's future scores.

**13. Changing the level ladder needs a programmer: add a Levels page**
- Add, rename, move and remove levels. Before saving, shows how many players
  would move up.
- Refuses two levels with the same starting points, and a ladder that does not
  start at 0.
- Risk: low.

**14. Adding a badge needs a programmer: add a Badges page**
- Name, description, picture from a fixed set, measure and target. Before
  saving, shows how many players would earn it at once.
- A badge someone holds can be retired but not deleted.
- Risk: low.

**15. Staff cannot answer "why do I have these points?": add a page for each player**
- Opened from Players: totals, level, streak, badges and the full ledger.
- Add or take away points, with a reason that is required and kept. Take a
  player off the leaderboard or put them back.
- Files: new `src/app/admin/players/[id]/page.jsx`, `players/actions.js`,
  `src/lib/adminPlayers.js`.
- Risk: medium. It changes a player's score.

**16. Dane cannot tell whether the game layer works: add a game report**
- For the last 30 days: players each day, rounds finished, how many came back
  within seven days, players on a streak, points given by game and rule, and
  the questions most people got wrong.
- Lists accounts with unusual scores for a person to look at. It never
  punishes anyone by itself.
- A failed read shows an error, never zeros.
- Files: `supabase/schema.sql` (a counting function), new
  `src/lib/gameReport.js`, new `/admin/game-manager/report`.
- Risk: low.

### Phase 4: bringing people back

**17. A player has nothing to share: add a result card without spoilers**
- After a round, a "Share" button gives a small block of right and wrong
  squares, the score and a link. The strategy document calls this "the entire
  launch marketing budget".
- Risk: low.

**18. Nothing reminds a player to keep going: add short messages on the dashboard**
- The PressPlay version of Normie's reminders: "Play today to keep your six-day
  streak", "20 points to Fact Finder". Staff can edit or switch off each one in
  the Game Manager.
- Adds one private table, `game_messages`.
- On the site only. No email or phone alerts.
- Risk: low.

## Not in this plan

- Prizes, a rewards shop, or anything bought with points: needs a lawyer first.
- Public player profile pages, teams, friends and private leagues.
- A separate leaderboard for each newspaper: needs publisher accounts.
- Public pages for the three games that are drafted daily but cannot be played:
  Community Pulse, Complete the Local Headline and Guess the Neighborhood. When
  one gets its page, it earns points once it is added to the rules above.
- Email or phone reminders.

## Decided by Dane, 27 December 2026

1. **Who sees the leaderboard:** registered players only.
2. **Existing players:** shown from the start by display name, with the way out
   built first.
3. **How the tickets go in:** Phase 1 now, each later phase when the one before
   it is live.
