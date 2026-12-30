# PressPlay Today: what is built so far

*Written 8 November 2026, checked line by line against the code on `main` at
that date. Updated 9 November 2026 for the private full-copy store (PP-3).
Updated 29 November 2026 for the fixes merged on 28 and 29 November (#13 to
#20): the robots.txt name match, the largest-article pick, the 2 MB and
web-page-only limits, the 14-day story clean-up, the slid-forward sample feed
dates, the whole-run time limit, the shared page cap per outlet and the
skipped failed links. Updated 29 November 2026 for the two changes merged
after that (#21 and #23): the attention score now counts how many outlets
cover a story, and a private `/admin` page lists the top stories. If the code
changes, this document can go out of date; the code is always the final word.*

PressPlay Today ("Where the News Becomes a Game") is meant to turn the day's
biggest news stories into short games people play every day. **None of the
games exist yet.** What exists is the foundation underneath them:

1. a **news pipeline** that collects headlines from ten news sites and ranks them,
2. a **database** ready to hold stories, games, players and their scores,
3. a **website** whose homepage lists the top-ranked stories, plus a
   password-protected admin page,
4. three **design mockups** showing what the finished product should look like, and
5. the **work loop** that builds and checks every change.

Each is described below, then a closing list of what is not built yet.

---

## 1. The news pipeline: collecting and ranking stories

### Where the stories come from

Most news sites publish an **RSS feed**: a machine-readable list of their
latest headlines, each with a short summary, a date and a link. PressPlay
reads those feeds instead of the websites themselves.

The list of feeds lives in one file, `data/feeds.json`. It holds **18 feeds**
today, each tagged with a **category** (a short code such as `top` or `tec`):

| Feed | Category |
|---|---|
| NPR Top Stories | Top Story |
| BBC News | Top Story |
| NYT Home Page | Top Story |
| MarketWatch Top | Business |
| The Verge | Technology |
| Ars Technica | Technology |
| ESPN News | Sports |
| Variety | Entertainment |
| ScienceDaily | Science |
| The Denver Post | Local |
| Denverite | Local |
| Colorado Sun | Local |
| Colorado Public Radio | Local |
| 9NEWS Denver | Local |
| KDVR FOX31 Denver | Local |
| Westword | Local |
| BBC News Politics | Politics |
| UPI Odd News | Strange but True |

Nine categories are defined (Top Story, Politics, Business, Technology,
Sports, Entertainment, Science, Local, Strange but True), and every one of
them now has at least one feed. BBC News Politics was added after reading BBC's feeds page, which
says: "We encourage the use of BBC News feeds as part of a website, however,
we do require that the proper format and attribution is used when BBC News
content appears." Its stories are credited "BBC News Politics", with no BBC logo. UPI Odd News was
added after Dane read UPI's Terms of Use himself (UPI's site turns away
automated readers, so a machine could not) and approved showing its
headlines, snippets and links. UPI posts odd news on weekdays only, so from
Sunday afternoon to Monday late morning (Eastern time) its newest story is
older than the 48-hour cut-off and Strange but True shows 0. Adding or
removing a feed is just an edit to that file. The file itself carries a reminder to check each publisher's RSS terms
of use before going live.

### What happens to each story ("ingestion")

**Ingestion** means fetching the feeds and storing what they contain. The
logic is in `src/lib/ingest.js`. For every feed, at the same time:

1. **Fetch** the feed (giving up on a feed after 15 seconds).
2. **Clean** each item: strip out web formatting so only plain text is left.
3. **Skip** an item that has no headline or no link, or whose date is
   unreadable.
4. **Drop anything older than 48 hours.**
5. **Keep only five things in public**: the headline, a snippet of at most
   280 characters (cut at a word, ending in "…"), the source's name, the
   publication time, and the link. Plus the feed's category. (Full article
   text, only for outlets that allow it, goes somewhere private: see
   "Full copy, kept private" below.)
6. **Score it.** Each story gets an **attention score** from 0 to 100, made
   of two parts (`attentionScore` in `src/lib/ingest.js`):
   - **Freshness**, at most 80: a brand-new story gets 80, and that halves
     roughly every 8.3 hours (about 29 at 12 hours old, about 1 at 48).
   - **Coverage**, at most 20: 5 points for each outlet beyond the first
     that covers the same event (see "events" in section 2). Two stories from
     the same outlet count once; one outlet adds nothing; five or more
     outlets add the full 20.

   The total never goes above 100. Freshness stops at 80 so that a fresh
   story several outlets carry always outranks a fresh story only one outlet
   ran. A story just collected is not in an event yet, so it is first scored
   on freshness alone; after the stories are grouped into events, a second
   step (`boostAttention`) recounts the outlets on each event from the last
   48 hours and rewrites the score of any story whose number changed. If the
   grouping fails, that step is skipped and the run says so. Ideas for a
   smarter score still not built (social sharing, search trends, what
   readers click) are listed in the README.
7. **Save it** to the `stories` table in the database. Each story is
   identified by the feed's own ID for it (or its link, if the feed gives
   none), so running ingestion again **updates** a story already saved
   (refreshing its score) instead of saving a second copy. This
   save-or-update is called an **upsert**.
8. **Clear out old stories.** Every real run (not a dry run) deletes stories
   more than 14 days old (`STORY_RETENTION_DAYS`), except any story that has
   a game or a prediction, since deleting it would take players' answers and
   points with it, and any story picked for Today's Five (the `todays_five`
   table refuses to let a picked story be deleted). It reads the old stories,
   sets the keepers aside itself, and deletes the rest by id in batches of
   `STORY_DELETE_BATCH`, so no request grows as picks pile up over the
   months. If any of those lookups fails, it deletes nothing that run. The
   run summary says how many it removed, or FAILED if a delete went wrong.

If one feed fails (site down, bad data), the others carry on; the failure is
reported as a "non-fatal" error rather than stopping the run.

### Full copy, kept private

Since PP-3 (9 November 2026), PressPlay can also keep the **full text** of a
story, to build neutral fact lists from all sources later. It is never shown
anywhere. The rules, in `src/lib/fullCopy.js`:

- **Only for outlets Dane has switched on.** Each feed in `data/feeds.json`
  has a `fullCopy` setting, off unless set. Since PP-79 (25 December 2026)
  Dane chose to copy a few Denver outlets privately **without asking them
  first**, as sample data while PressPlay has no feed agreements: today
  Colorado Sun and KDVR FOX31 (page method) and Colorado Public Radio (feed
  method). The other fifteen feeds are off. Still private, still never
  published, and robots.txt is still honoured.
- **Two ways to get it**, chosen per feed by `method`: `"feed"` reads the full
  text the feed itself carries in its `content:encoded` field (some publishers
  offer a full-text feed; the ordinary description is a teaser and is never
  used); `"page"` opens the article page and keeps its paragraphs, but only if
  the site's **robots.txt** (a file where a site says which pages automatic
  readers may open) allows our reader. If robots.txt cannot be read, the page
  is not opened. No paywall or login is ever got around.
- **robots.txt rules written for us count**, whatever version follows the "/"
  and in any mix of capitals: `PressPlayToday/0.1`, `pressplaytoday/2.0` and
  `PRESSPLAYTODAY` are all our reader; another robot's name, or a part of
  ours (`pressplay`), is not.
- **The real article is kept.** From a page, the article block with the most
  paragraph text is kept (the earlier one wins a tie), so a small
  related-story card ahead of the story is not mistaken for it.
- **Only a web page, at most 2 MB.** A reply is read only if it is a web page
  (`text/html` or `application/xhtml+xml`), and never past 2 MB. Any reply
  not used (a redirect, an error, the wrong type, too big) is hung up on, with
  a short named error such as `not a web page (application/pdf), not read`
  that never holds page text.
- **One page cap per outlet.** Per outlet per run, however many feeds it has,
  at most 15 pages are stored and at most 25 page requests are sent, so links
  that keep failing cannot block the stories behind them. "www.outlet.example"
  and "outlet.example" are the same outlet. One outlet's feeds share that cap
  and take turns, one page at a time; different outlets fetch side by side.
- **One time limit for the whole run.** Page fetching has one deadline, 40
  seconds from the start, shared by every outlet, well inside the scheduled
  run's 60-second limit. No new page is started with less than 10 seconds
  left; those wait for the next run, and the summary says how many. Text is
  saved five pages at a time as it arrives, so a run cut short keeps what it
  got.
- **Failed links are left alone for a day.** A page link that fails, that
  robots.txt refuses or that comes back as a teaser is written to the private
  `failed_links` table and skipped for 24 hours (`FAILED_LINK_RETRY_HOURS`),
  without counting against the outlet's cap; the run prints how many it
  skipped and how many it newly recorded, or FAILED if the table could not be
  read or written.
- **Stored privately** in the `story_bodies` table (below), never in the
  public `stories` table. Text shorter than 200 characters is a teaser, not
  the article, and is not stored.
- **Never in a log.** Errors name the feed and the link, never the text; the
  run reports only counts ("Full copy: on for 3 of 18 feeds").
- **Kept 30 days**, then deleted on the next run.
- **Not safe to switch on yet: nothing left on that list.** The PP-3 review
  (9 November 2026) named six fixes needed before any outlet's `allowed` is
  turned on. All six are done (pull requests #14, #15, #16, #18, #19 and #20,
  on 28 and 29 November 2026) and are described above. Turning an outlet on
  is Dane's decision alone: on 25 December 2026 (PP-79) he switched on three
  Denver outlets (Colorado Sun, Colorado Public Radio, KDVR FOX31) without
  asking them first. **That stored text is never sent to Claude.** The Sun
  and Colorado Public Radio block both OpenAI's and Anthropic's crawlers in
  robots.txt, so it is kept for us as sample data only. Text goes to
  Claude (fact sheets, local predictions) only for a feed that also has `"sendToAI": true` in its `fullCopy`; none does, so fact
  sheets stay idle and predictions work from headlines and snippets.

A dry run never opens an article page and stores nothing.

### Three ways to run it by hand

The command-line tool is `scripts/ingest.mjs`, run through these three
shortcuts:

| Command | What it does |
|---|---|
| `npm run ingest` | Fetches all 18 feeds and saves the results to the database. If the database settings are missing, it says so and falls back to a dry run. |
| `npm run ingest:dry` | Fetches all 18 feeds, prints how many fresh stories each category got (`By category: top 49, pol 17, …`) and the top 10 by attention score, **writes nothing**. |
| `npm run ingest:local` | Needs no internet: reads a sample feed file kept in the repository (`scripts/sample/sample-feed.xml`) and prints what it found. Writes nothing. Each run slides the sample's dates forward together so the newest story is three hours old, so it finds stories on any day (the one story meant to be too old is still dropped). |

All three read the settings file `.env.local` if one exists (see section 5).

### The automatic run every 20 minutes

The site is hosted on **Vercel**, a service that runs websites, and Vercel can
call a web address on a timer (a **cron job**). `vercel.json` tells it to call
`/api/cron/ingest` every 20 minutes. That address is handled by
`src/app/api/cron/ingest/route.js`, which runs exactly the same ingestion as
`npm run ingest` and replies with how many stories it fetched, how many it
saved, and any feed errors.

To stop strangers triggering it, the address checks a password,
`CRON_SECRET`, which Vercel sends automatically. If that setting is missing
or empty, the address refuses to run at all (it answers 503 and names
`CRON_SECRET`), so a forgotten setting never leaves it open; a wrong password
gets 401.

### Fact sheets, written by Claude (PP-5)

Ten minutes after each ingestion run, Vercel calls a second address,
`/api/cron/fact-sheets` (also `npm run fact-sheets`; `npm run fact-sheets:due`
only lists what is waiting and calls nothing). It looks for events whose
stories have full copy from two or more outlets and sends up to three of them
to **Claude** (Anthropic's AI; model Claude Haiku 5.5, its cheapest), with
`src/lib/factSheets.js`. For each event the AI first says whether every story
really reports the same event; any that do not are split off, and stories
that report the same other event are moved together into one new event. From
the rest it writes a neutral fact sheet: each fact with the
outlets that report it, plus every point where the outlets disagree. The
sheet goes in the private `fact_sheets` table. Stories with no full copy are
left out, so nothing is written until an outlet's full copy is switched on.

**Spending stops at $10 a month for each newsroom** (PP-135). Every call is booked in the private
`ai_spend` table before it is made, against one newsroom (its `newsroom_id`; leaving it out is an error, never a quiet newsroom 1), at the most it could cost, and the step
stops, saying so, when that newsroom's month (UTC) would pass $10. One newsroom at its cap never stops another. Each newsroom's daily drafts are booked to that newsroom (PP-137); only the shared fact sheets count toward the first newsroom, so with one newsroom the most is still $10. The dashboard's AI Spend This Month shows the signed-in admin's own newsroom only. One file,
`src/lib/aiSpend.js`, holds the cap and does the booking, the month's total and
the settling for every caller; no other file writes to `ai_spend`. A typical sheet costs
roughly a quarter of a cent (around 10,000 tokens in and 3,000 out, at $0.10
and $0.50 per million; a rough figure, since the model's thinking counts as
output and varies), so $10 covers thousands. A call whose prompt is over
100,000 tokens pays the higher rate ($0.50 in, $2.50 out) for the whole
request, and the count knows it: any event long enough that it could cross
that line is booked at the higher rate; the longest event allowed is booked
at about 34 cents, the most it could cost. The model's thinking tokens are billed as output and are
counted in the real cost. An event is sent again only when a new story has joined
it: a story whose copy expires after 30 days is not a change, and a stored
sheet is never replaced by one written from fewer stories. A call that gets
no answer (too slow, connection lost) counts at its most-it-could-cost
figure and is tried at most twice for the same stories, then the event waits
for a new story. Each call is stopped after 200 seconds, with no automatic retries, and a new call starts only
if a whole one still fits in the run's 270 seconds, so Vercel's 300-second
limit never cuts a run off mid-call. Because the address spends money, it
refuses to run at all when `CRON_SECRET` is not set.
Without `ANTHROPIC_API_KEY` the step does not run and says so.

---

## 2. The database

The database runs on **Supabase**, a hosted service that provides a
**Postgres** database (an industry-standard database) plus user sign-in.
Its whole design is in one file, `supabase/schema.sql`, which is run once in
Supabase's editor to create the **tables** (think: spreadsheets with fixed
columns).

| Table | What it is for | Used by anything today? |
|---|---|---|
| `stories` | One row per news story: headline, link, source, category, snippet, publication time, attention score. Stories more than 14 days old are deleted by ingestion, unless they have a game or a prediction or were picked for Today's Five, or are hidden. Staff can hide a story from the public site (`hidden_at`); ingestion never un-hides it. | **Yes.** Ingestion writes it; the homepage reads it. |
| `games` | A game built from a story: its type (quiz, prediction, poll or satire), its questions and answers, and a status: draft, approved, published or retired. Designed so the AI drafts and a human approves; it records who approved it. **Private since PP-105:** its payload holds the right answers, so only the server's key reads it. | No. |
| `profiles` | One row per signed-in player: a handle (public name), total points, current streak, last day played, and since PP-106 `leaderboard_hidden` (they left the leaderboard) and `top_level` (the highest level they reached, never lowered: the database refuses to delete a level a player holds until they are moved). The old `points` and `streak` hold no real score: points are the sum of the player's `point_events`. Since PP-130 a player's own key can change nothing on this table: the display name is saved only by the server (`/dashboard/settings`), and no two players can share one in any capitals (a unique index on the lower-cased, trimmed name). | **Yes.** `/dashboard/settings` changes the name and `leaderboard_hidden`; registration and sign-in write the name. |
| `plays` | An early design that nothing uses: one row per player per game with an answer and points. Since PP-106 a player can only read their own rows, never add one (the old rule let them write their own `points`); it is not a score. Deleting it is a later decision. | No. |
| `predictions` | "What happens next?" questions tied to a story, with the options, when it resolves, and (later) the outcome. | No. |
| `prediction_picks` | Each player's pick on a prediction, and the points awarded. One pick per player per prediction. | No. |
| `todays_five` | Each day's Today's Five: one row per day and slot (1 to 5), naming the picked story's guid, who picked it and when. One day never holds the same story twice. A picked story cannot be deleted: the database refuses with an error, so a slot never empties without anyone noticing. Before saving, picks are checked by `checkPicks` (`src/lib/todaysFive.js`): exactly five, no story twice, each published within the last 48 hours. | Not yet written by anything (the picking screen is a later step); ingestion's clean-up reads it so it never deletes a picked story. |
| `story_bodies` | **Private.** The full text of a story, from outlets that allow it: how it was fetched (`feed` or `page`), the outlet, and when. Deleted after 30 days, and with its story. | Written by ingestion only for feeds with full copy on (none yet). |
| `failed_links` | **Private.** Article links whose page could not be fetched, that robots.txt refused, or that came back as a teaser: the link, the outlet, a short reason and when. Never any page text. Skipped for 24 hours, then deleted. | Written by ingestion only for feeds with full copy on by the `page` method (none yet). |
| `events` | **Private.** One row per news event: stories from different outlets about the same thing share one event, so one fact sheet can be written per event. Its key is the first story's guid. | **Yes.** Ingestion writes it every run (`src/lib/events.js`). |
| `story_events` | **Private.** Which event each story belongs to, one row per story, and who placed it (`rule` for ingestion's word rule, `check` for a later move). Deleted with its story. | **Yes.** Ingestion writes it every run; the fact-sheet step's check (PP-5) can move a story to another event (`moveStory`), and ingestion never undoes that. |
| `staff` | **Private.** Who may use the admin and as what: a Supabase Auth user id and a role, `admin` or `editor` (PP-46). Deleted with the account. Added by an admin on the Users page (PP-47). | No. Read by the admin on every page and action. |
| `pages` | Pages staff build in the admin (PP-49): an address (`slug`), a title, a status (`draft` or `published`) and an ordered list of blocks (heading, text, button link, game card, latest headlines) kept as JSON. The public may read published rows only; only the server writes. | **Yes.** `/admin/pages` writes it; `/<slug>` reads it. |
| `reader_questions` | **Private.** What readers send through an Ask the Newsroom block (PP-99): the question (up to 1,000 characters), the name and email if given, the page's address, a status (`new`, `following_up` or `closed`) and the day (Mountain time). No IP address, browser id or account. Saved only through the `save_reader_question` function, which counts and saves as one locked step so the 200-a-day limit holds in a burst. Never shown publicly. | **Yes.** `/api/questions` writes it; `/admin/questions` reads it and changes the status. |
| `newsletter_subscribers` | **Private.** Who joined the newsletter list through a Newsletter Signup block (PP-101): the address (kept in lower case, one row per address), the page's address, the consent sentence the reader saw when they signed up, and the day (Mountain time). No IP address, browser id or account. Saved only through the `save_newsletter_subscriber` function, which checks, counts and saves as one locked step: a repeat signup changes nothing, and at most 500 new addresses are kept a day. PressPlay sends no email to anyone on it. | **Yes.** `/api/subscribe` writes it; `/admin/subscribers` reads and removes rows and `/admin/subscribers/export` downloads it. |
| `community_events` | **Public: approved rows only.** Events people send in from `/events` (PP-100): title (up to 120 characters), the start as one moment in time (entered as Mountain time), place (200), short description (500), an optional `http` or `https` link (500), a status (`waiting`, `approved` or `declined`) and the day it was sent (Mountain time). No name, email, account or IP address. Named `community_events` because `events` already holds news groupings. The public keys may read `approved` rows only (a row policy) and cannot add or change any; the form saves through the `save_community_event` function, which counts and saves as one locked step so the 100-a-day limit holds in a burst, and only the server's master key may run it. | **Yes.** `/events` writes it (as `waiting`); `/admin/events` reads it and approves or declines; `/events` reads the approved ones. |
| `fact_sheets` | **Private.** One neutral fact sheet per event, written by Claude from the full copy of every outlet in it: what happened, the facts with the outlets behind each, and where outlets disagree. | Written by the fact-sheet step (`src/lib/factSheets.js`) once an outlet's full copy is on and `ANTHROPIC_API_KEY` is set. |
| `game_events` | **Private.** Anonymous counts of what readers do with the sample newspaper quiz (PP-90): opened, started, finished, went back to the story. One row per browser, day and kind, under a random id kept in that browser; no name, email, IP address or account. | **Yes.** `/api/game-events` writes it; `/newspaper-demo/results` reads it. |
| `game_answers` | **Private.** What each person answered (PP-104): the game, a short key for the question, their choice, and either their account or a random id from a cookie. One row per person per question; the first answer is kept. | **Yes.** `/api/answers` writes it and counts it for the results panel. |
| `game_feedback` | **Private.** What staff thought of a question or headline the AI wrote (PP-111): Good or Needs Work with reasons and a note, or an edit (the AI's words and theirs). One rating per person per question, which they can change. Each row belongs to one newsroom (PP-126), which only that newsroom's staff see. | **Yes.** `/admin/games/<id>` writes it. |
| `game_lessons` | **Private.** The one-sentence lessons every game drafter follows (PP-111), for one game or all, each on or off, suggested by the AI from the feedback or written by staff. Each belongs to one newsroom (PP-126), and only its games follow it. | **Yes.** `/admin/train` writes it; `src/lib/gameLessons.js` adds them to each drafter's instructions. |
| `game_lesson_uses` | **Private.** The lessons each game was written with (PP-111). | Written by `runDrafter` in `src/lib/drafterCron.js`; shown on the game's page. |
| `newsrooms` | **Private.** The newsrooms PressPlay serves (PP-113). One exists, "First newsroom" (id 1). `staff`, `games`, `game_feedback` and `game_lessons` each carry a `newsroom_id`; everything saved before it, and any row added without naming one, belongs to newsroom 1. Since PP-126 the feedback and lessons screens, the lesson updates and the drafters' lessons read it, so each newsroom's are its own. The Games list, game pages, edits and publishing are split by newsroom since PP-136; daily drafts per newsroom come in a later ticket (PP-137). | **Yes**: `src/lib/newsrooms.js` and `staffOf` in `src/lib/staffServer.js`. |
| `point_events` | **Private.** The points ledger (PP-106): one row per award, with the player, the rule, the points (negative for a correction), the game and question, the Mountain-time day, an optional reason and staff member, and a unique `award_key` so an award is never given twice. Only ever added to. Deleting a game keeps its awards; deleting a player deletes theirs. A player's total is the sum of their rows. | **Yes**, since PP-107: every signed-in answer to a quiz, Know Your City or Fact, Fiction, or Satire round adds its rows (`correct_answer`, `finish_round`, `perfect_round`, `streak_week`). Nothing shows points to players yet. |
| `game_rules` | **Private.** What each kind of award is worth, found by a fixed key (`correct_answer` 10, `finish_round` 5, `perfect_round` 20, `correct_prediction` 20, `streak_week` 25), with a label, on or off, and who changed it. Changing one affects future awards only. | Read by `loadRules` in `src/lib/points.js` every time points are worked out. |
| `game_levels` | **Private.** The ladder: a name and the points where a level starts (Newcomer 0 up to Front Page Regular 7,500). No two share a name or a start. | Read for the dashboard's level (PP-128). |
| `game_badges` | **Private.** Named achievements: a measure and a target (for example 50 correct answers), for one game or all, active or retired. Eight to start. | Read and given by `src/lib/badges.js` (PP-133). |
| `player_badges` | **Private.** Which badge a player earned and when, once each. | Written by `src/lib/badges.js`; never deleted (PP-133). |
| `ai_spend` | **Private.** One row per call to Claude: what it was booked at beforehand, what it really cost, and how it ended. The $10-a-month cap of each newsroom (`newsroom_id`) is counted from it. | Same as `fact_sheets`. |
| `drafter_runs` | **Private.** One row per run of a daily game drafter (PP-69): its name, the newsroom it ran for (`newsroom_id`, PP-137), when, an outcome word, a one-line report and the first error line. Records older than 30 days are deleted. The points catch-up files its records here too, under the first newsroom, as it works for the whole site. | Written by `/api/cron/drafters/<name>` (`src/lib/drafterRuns.js`); Game Drafters Today on the dashboard shows the signed-in admin's newsroom. |
| `schema_mark` | **Private.** One row: a short code for the version of `supabase/schema.sql` last run to the end, and when (PP-124). | The last statement of `supabase/schema.sql` writes it; the hourly `npm run db-schema:check` reads it. |

(The ticket for this overview listed five tables; the schema had six, with
`prediction_picks` the sixth. `story_bodies` made seven on 9 November 2026; `events` and `story_events`
made nine the same day; `fact_sheets` and `ai_spend` made eleven; `failed_links` made twelve on 29 November 2026; `todays_five` made thirteen on 30 November 2026.)

**What the hourly database check notices (PP-124).** `npm run db-schema:check`
first compares the names of tables, columns and functions in `supabase/schema.sql`
with the live database, then compares the file's version code with the one saved
in `schema_mark`. The code is worked out from the whole file, so a change to an
access rule, to what a function does, or to a word inside quotes is noticed even
when no name changes. Comments and blank space outside quotes and function bodies
do not count. After editing the file, run `node scripts/db_schema_mark.mjs` to
refresh the code; `npm run verify` fails if it was not run. The check only reads.
It does not read the live access rules or functions themselves, so a change made
by hand in Supabase, without the file, is still not noticed.

**Row Level Security** (database rules about who may read or change which
rows) is switched on for every table: anyone may read stories, published
games, predictions and Today's Five (which only the server may write); a player may see and update their own profile, and
see their own plays and add their own picks. `story_bodies`, `failed_links`, `staff`, `events` and
`story_events` have **no** rule letting
anyone read it, and the public and signed-in keys are refused access to it
outright, so only the server can read full copy or the event groups. The server's own master key
(below) skips these rules, which is how ingestion writes stories.

### Backups (PP-35)

PressPlay's database sits on Supabase's **free** plan (moved 14 December
2026), which keeps **no backups of its own** and caps the database at 500 MB
([pricing](https://supabase.com/pricing)). It also **pauses a free project
after a week of low activity** ([Supabase's page](https://supabase.com/docs/guides/platform/free-project-pausing));
a paused project can be restored from the dashboard within 90 days, and
nothing promises that a nightly copy counts as activity, so do not rely on it.

So the Mini takes its own copy every night at 2:45 AM Mountain time:

- `scripts/db_backup.sh` (run as `npm run db-backup`, under Doppler) dumps the
  `public` and `auth` schemas with `pg_dump` into
  `~/pressplay-backups/pressplay-YYYY-MM-DD.sql.gz`, keeping the newest 14. It
  writes to a hidden `.partial` file first and only renames it once the file
  is whole: a valid gzip, ending with the dump's closing line, naming at least
  one of the tables in `supabase/schema.sql`. A copy that is whole but lacks
  some of those tables (a change merged whose SQL may not have been run yet) is
  **kept**, and the run still exits non-zero with one plain line naming every
  missing table and saying the copy was kept. A cut-off, empty or unrelated
  copy is not kept. A failed run prints one plain line (the password never
  appears).
- Every run, good or failed, leaves `last-run.json` in the backup folder
  (`{ "ok", "at", "reason", "copy" }`, never the password), written whole or
  not at all.
- The password is `SUPABASE_DB_PASSWORD` in Doppler (project `pressplay`).
  The address comes from `NEXT_PUBLIC_SUPABASE_URL`. If the Mini cannot reach
  the direct address (the free plan answers over IPv6 only), put the "Session
  pooler" host in `SUPABASE_DB_HOST` and `postgres.<project ref>` in
  `SUPABASE_DB_USER`, both from Supabase's Connect panel.
- `scripts/install_db_backup.sh` installs the nightly launchd job
  (`com.pressplay.db-backup`); it has `--status`, `--uninstall` and
  `--print-plist`.
- `npm run db-backup:check` (`src/lib/dbBackupCheck.js`) exits 1 with one line
  when there is no copy, the newest is over 36 hours old, it is under half
  the size of the one before, or `last-run.json` says the last run failed
  (even with a fresh copy in the folder; the next good run clears it). With no
  record yet it judges the files alone; a record it cannot read fails the
  check and says so. Spirality runs it hourly as the `db-backup`
  application check (`spirality.project.json`) and raises an alarm on
  PressPlay's bus.
- After the copy is in place (also a copy kept despite a missing table), the
  same run sends an encrypted copy off the Mini; see the next part.

**The copy off the Mini (PP-125).** If the live database and the Mini were lost
together, every player account and point would be gone, so each night's copy is
also kept somewhere else, scrambled so nobody without the key can read it
(Dane chose answer A, a private GitHub repository, 28 December 2026):

- `scripts/db_offsite.mjs upload <copy>` runs at the end of `db_backup.sh` (the
  judging, encrypting and pruning live in `src/lib/dbOffsite.js`). It encrypts
  the copy **before** anything leaves the Mini, with AES-256-GCM (built into
  Node; it also notices a damaged or changed file), and uploads it as one
  release named `pressplay-YYYY-MM-DD`, holding `pressplay-YYYY-MM-DD.sql.gz.enc`,
  in the private repository `mentor24-maker/pressplay-machine-backup` (the
  project's `githubRepo` with `-machine-backup` on the end).
- **The key** is `PRESSPLAY_BACKUP_KEY` in Doppler (project `pressplay`), at
  least 20 characters. It is never printed, never on a command line and never
  stored beside the copies. Dane keeps the same password in his password
  manager: **lose it and the off-Mini copies cannot be opened by anyone.**
- **Before every upload** it asks GitHub whether the repository is private. If
  it is not, or that cannot be told, nothing is uploaded and the run fails.
  With no key, nothing is uploaded either.
- **Read back:** it downloads tonight's file, decrypts it and compares it byte
  for byte with the copy on the Mini. Only then does it delete older releases,
  keeping the newest 14 (the same number as on the Mini).
- **A failure never hides the local copy.** The run still exits non-zero, but
  `last-run.json` keeps reporting the local backup alone. The off-Mini step
  has its own record, `offsite-last-run.json`, in the backup folder.
- `npm run db-offsite:check` (`scripts/db_offsite_check.mjs`) reads that record,
  needs no key and no network, and exits 1 with one line when the last run
  failed, when the newest good off-Mini copy is over 36 hours old, or when
  there is no record (the key or repository was never set up). Spirality runs
  it hourly as the `db-offsite` application check and raises an alarm on
  PressPlay's bus.
- **Set-up, once:** (1) a session creates the private repository
  `mentor24-maker/pressplay-machine-backup` (with a first commit, so releases
  have a branch to point at) and confirms GitHub says `PRIVATE`; (2) Dane
  saves `PRESSPLAY_BACKUP_KEY` in Doppler and in his password manager.

**Getting a copy back on a new Mac.** Needs `gh auth login` (GitHub), the
Doppler login, and a checkout of this repository:

```bash
gh release list --repo mentor24-maker/pressplay-machine-backup
npm run db-offsite:fetch                # the newest night; or: npm run db-offsite:fetch -- 2026-12-28
npm run db-restore:check -- ~/pressplay-restore/pressplay-YYYY-MM-DD.sql.gz
```

`db-offsite:fetch` decrypts into `~/pressplay-restore/` (a folder only you can
open) and prints the restore-check line to run next. If Doppler is lost too,
the key is in Dane's password manager: put it in the environment as
`PRESSPLAY_BACKUP_KEY` and run `node scripts/db_offsite.mjs fetch`.

**First restore from an off-Mini copy:** done on 28 December 2026 at 7:22 PM
Mountain time, on the Mini. That night's copy was fetched from GitHub, was byte
for byte the same as the Mini's, and restored into a throwaway database with
32 tables and 10,944 rows, each table's count matching the copy. The steps on a
new Mac have not been tried.

**Proof that a copy restores (PP-121).** A backup nobody has restored is a
hope, so once a day the Mini loads the newest copy into a throwaway database
and counts the rows:

- `npm run db-restore:check` (`scripts/db_restore_check.mjs`; the judging is in
  `src/lib/dbRestoreCheck.js`) takes the newest `pressplay-YYYY-MM-DD.sql.gz`
  in the backup folder, or the file named after it
  (`npm run db-restore:check -- <file>`). It starts its own temporary Postgres
  in a new private folder under `/tmp` (listening on no network port at all,
  only a local socket inside that folder), creates empty stand-ins for
  Supabase's own roles, loads the copy, and counts the rows of every `public`
  table and of `auth.users`. Each count is compared with the number of rows the
  copy itself holds. Then it stops the temporary database and deletes its
  folder, whether the run went well, failed or was interrupted. If a run is
  killed outright (the relay's force-kill after its time limit, a crash, a
  power cut) it cannot clean up, so the next run first stops and removes any
  `pp-restore-*` folder in `/tmp` that belongs to this user and whose run
  (the process id saved in the folder) is no longer alive.
- It prints one line: `Database restore ok:` with the file, tables and rows, or
  `Database restore FAILED:` naming the tables that are absent or differ, or the
  step that went wrong (a cut-off or empty copy, no Postgres installed). It
  exits 1 on a failure. It never connects to the live database, needs no
  password, and never prints a row (the copies hold emails and password hashes).
- Spirality runs it once a day as the `db-restore` application check
  (`spirality.project.json`, limit 90 seconds, inside the 180 the relay gives all application checks together) and raises an alarm on
  PressPlay's bus when it fails.
- It uses the Mini's Postgres 16 (`/opt/homebrew/bin`), which loads a copy
  made by a newer `pg_dump` apart from harmless errors (a setting version 16
  does not know, Supabase helpers the copy refers to but does not hold). Those
  errors are counted, not shown; only the row counts decide.
- Every Postgres program the check starts runs with `LC_ALL=en_US.UTF-8`;
  without a valid locale, Postgres on this Mac refuses to start.

**First real restore:** 28 December 2026, `pressplay-2026-12-27.sql.gz`:
17 tables (16 in `public`, plus `auth.users`), 9,962 rows, every count equal to the
copy's own.

**To restore one by hand** into a throwaway local database (never the live
one), the check above is the tested way. Doing it yourself, start a scratch
Postgres 16, create the roles `anon`, `authenticated` and `service_role`
first, then `gunzip -c ~/pressplay-backups/pressplay-YYYY-MM-DD.sql.gz | psql
<scratch database>`. Expect errors about Supabase's own roles and `auth`
helpers; the `public` tables and rows still load.

---

## 3. The website

The website is built with **Next.js**, a framework (a ready-made structure)
for building websites with **React**, a popular tool for building web pages.
Today it has **two pages**: the public homepage, in `src/app/page.jsx`, and
a private admin page (below). Both are wrapped by `src/app/layout.jsx`, which adds the top bar with the "PressPlay Today" name
and sets the browser-tab title. The colours (navy, royal blue, teal) are the
brand colours from the strategy document.

What the homepage shows depends on the database:

- **Database settings missing:** an "Almost there." page with three setup
  steps (create the Supabase project and run the schema, fill in the settings
  file, run `npm run ingest`).
- **Database reachable but the read fails** (wrong project, schema not run,
  bad key): a "Can't read the stories table." page that shows the database's
  web address (not a secret), the actual error message, and three things to
  check. This was added in an earlier fix so a broken connection no longer
  looks like an empty list.
- **Working, but no stories yet:** the heading, plus a note that the
  `stories` table is empty and to run `npm run ingest` (and that the
  connection itself is fine).
- **Working, with stories:** "Today's most viral stories, curated." and the
  **top 20 stories by attention score**. Each card shows the category, the
  attention score, the source, the publication time, the headline, the
  snippet, and a "Read the original →" link that opens the publisher's page
  in a new tab.

The page is rebuilt at most every **5 minutes**, so a new ingestion run can
take up to five minutes to appear.

### The public site's look (PP-93)

- **Playing happens in a royal blue panel**: a 1px `#4169E1` border, 25px
  corners and a very pale blue background (`--panel`). The four games, the
  registration box and the sign-in box use it.
- **Royal blue is the site's blue** (`--blue`) for buttons, links and most
  outlines. The logo keeps its own brighter blue.
- **Each game has a colour**, a pale `color` and a strong `ink` in
  `src/lib/games.js`: blue, amber, green and violet. They colour its card on the
  home and Games pages and the band at the top of its page
  (`src/components/GameHeader.jsx`).
- **No light grey borders.** `src/lib/publicLook.test.mjs` fails when an outline
  or text colour is under 4.5 to 1 on its background.

The values are at the top of `src/app/globals.css`. The admin screens have
their own (`docs/ALPHIRE_UX.md`).

### The events calendar (`/events`, PP-100)

A public page listing upcoming local events under a heading for each day, with a
form for anyone to send one in. It shows only **approved** events (staff decide in
`/admin/events`), from the start of today on, soonest first, each with its title,
time, place, description and link. **All days and times are Mountain time**, and
the page says so. An event stays through the end of its Mountain-time day (no end
time is asked for) and drops off after midnight; the list is worked out fresh on
every visit, so nobody tidies it. With no events it says none are listed yet. A
failed read says the events could not be loaded, never "none". The page reads with
the public key, so the database itself hands out approved events only.

The form asks for Title (up to 120 characters), Date and Time (Mountain time),
Place (200), Short Description (500) and an optional Link (500, `https://` or
`http://` only). The server checks every field again, reads the date as
`America/Denver` (not the server's own UTC clock; the hour skipped on the spring
clock-change day is refused, and the repeated autumn hour means its first time),
and refuses a past date or one more than a year ahead. A refusal says why in plain
words and keeps everything typed. A hidden trap field gets the ordinary thank-you
and saves nothing. At most 100 events a day are saved across the site (counted and
saved as one step in the database) and at most 5 in 10 minutes from one internet
address (held in the server's memory only, never saved). Nothing typed is written
to a log, and links open with `rel="nofollow noopener noreferrer"`. A Vercel
preview copy saves nothing and says so. `events` is in `RESERVED_SLUGS`, so a
built page cannot take the address, and the site menu has an Events link. The code
is in `src/lib/communityEvents.js`.

### Playing, and how everyone answered (PP-104)

Each game page has two columns (one on a phone), modelled on Normie's Current
Poll and Previous Results: the game on the left, and on the right how everyone
answered the question just finished (`src/components/PlayBoard.jsx`).

- **Anyone can play.** No account is needed on the left.
- **The right column is for registered players.** Anyone else sees an invitation
  to register there, with the form in the panel. The server does not send them
  the figures.
- **Every answer is saved once per person per question**
  (`src/lib/gameAnswers.js`): under the account, or under a random id in a
  cookie. When that browser signs in and next answers (registering in the panel
  counts), its answers move to the account.
- **Signed-in answers earn points (PP-107).** After `/api/answers` saves a
  registered player's answer, `awardPlayer` (`src/lib/pointsEarned.js`) works out
  everything they are owed and adds it to the ledger: 10 for each right answer,
  5 for finishing a round, 20 more when all of it is right, and 25 on every
  seventh day in a row (a day counts when they finish a round or lock a What
  Happens Next? pick, by the Mountain-time calendar). A perfect five-question
  round is 75; three right out of five is 35. The numbers are read from the
  Game rules each time, and a rule switched off pays nothing. The first answer
  counts, so playing again earns nothing; only a current round pays (the newest
  of its kind, or replaced less than 24 hours before the answer was saved); the
  day and that test use when the answer was SAVED. Answers given before
  registering are paid when they join the account, for every game they cover.
  Every award has a fixed key, so working it out twice adds it once. The points
  are worked out after the reply has been sent (`after()` in the route), so a slow
  or failed award never delays, loses or changes the reply: it is logged, and the
  daily catch-up (a later ticket) pays what was missed. A streak is counted from
  the answers and from the finished-round days already in the ledger, even if
  staff later retire a game, and a seventh-day bonus already in the ledger is never
  paid again when the run grows or earlier answers join. Switching `streak_week`
  off and on again pays the bonuses earned while it was off (intended: the
  rule is worked out from the answers each time); only a rule's points are never
  changed for awards already given. A round staff retired still pays for
  answers given while it was current (retiring keeps its publish time; a draft or
  an unpublished game pays nothing). A newer round closes an older one's window
  only for answers saved from 24 hours after it was published until staff retired
  it (retiring records `retired_at` in the game's payload; a round retired before
  that was recorded blocks nothing, since nobody can tell when it came down), so
  after a bad round is retired the older one pays again. Each seventh-day bonus
  belongs to one block of seven days: a bonus already paid is matched to its block
  and only the blocks left over are paid, on their own seventh day, so earlier
  answers joining can never cost a player a bonus nor date one in the wrong week.
  Any saved What Happens Next? pick counts as a streak day by its saved time,
  whatever its wording now. A Daily News Quiz, Know Your
  City quiz or Fact, Fiction, or Satire row the public page would skip does not
  count as a newer round. Visitors without an account
  earn nothing. What Happens Next? pays when staff record a result (next point).
- **The game pages hold no right answers (PP-105).** A browser is sent the
  questions and options only: no answer, explanation, source name or story
  link (for Fact, Fiction, or Satire the source and link exist only on a real
  headline, so they would give the answer away). Once a player answers,
  `/api/answers` replies with the right answer, explanation, source and link
  for that one question, to signed-in and signed-out players alike, and the
  game shows "Checking your answer…" until it arrives (a failure shows Retry
  with the same choice). The reply is sent even when nothing is saved by
  design (a preview copy of the site, the day's limit on visitor answers).
  Only registered players also get the figures. Each game module has a full
  shape (`fullQuiz`, `fullRound`) for the server and the admin preview, and
  the public shape (`publicQuiz`, `publicRound`) is cut down from it. The
  `games` table is private: the public and signed-in keys cannot read it, and
  the site reads it with the server's key. What Happens Next? holds no answer
  (the result is public once staff record it).
- **A daily catch-up pays what was missed (PP-109).** Once a day, after midnight
  Mountain time (`/api/cron/points`, `30 7 * * *` UTC: 12:30 AM in winter, 1:30 AM in
  summer), `catchUp` (`src/lib/pointsCatchUp.js`) goes through every registered player
  with a saved answer and calls `awardPlayer`, the same function live play uses, so the
  rules are written once. The first run pays answers given before points existed; later
  runs pay anything live play missed. It is safe to repeat and to run while people play:
  every award has a fixed key, so a second run straight after pays nothing. It never
  takes points away, except to finish a result correction left half done. It works in
  parts and stops before the time limit (240 seconds); its record in `drafter_runs`
  (filed as `points-catch-up`, outcome `partial`) ends with `next:<player id>`, and the
  next run carries on after that player, to the end of the list, and then goes back to the first
  player and carries on up to and including the marker player, so players a failed night
  never reached are tried the next day (the time limit and the five-failures stop cover the
  whole run, and no player is tried twice in one run). A player who cannot be paid is recorded and skipped,
  so one bad player never blocks the ones after them; the run ends marked `failed` with
  the first error (also when it ran out of time), and the skipped player is tried again
  on the next full pass. Five failures in a row stop the run (the database is most likely
  down) and the next run carries on after them. A failed read of the last run is recorded
  as `failed` too, and does not wipe out an earlier carry-on marker. A rule switched off
  and later on again would pay for answers given while it was off, though the plan says a
  rule change affects future awards only; the Game Manager ticket must settle that. **Report-only** mode (`npm run points:report`, or `/api/cron/points?report=1`
  with the secret) counts what a run would pay by rule and writes nothing. `npm run points`
  runs it by hand without the time limit. It refuses without a matching `CRON_SECRET`.
  The admin dashboard shows its last run under Game Drafters Today. It also gives missed badges
  (PP-133) and its line says how many ("gave 3 badges"; report-only says "would give"). Nothing for answers without an account.
- **Points are shown as they are earned (PP-132).** `/api/points-earned` (`src/lib/roundPoints.js`) tells a game page what a
  round has earned. For a signed-in player it works out what is owed with `earnedAwards` (the one place the rules are written)
  and marks an award `paid` only when its row is in `point_events`; the figure shown for a paid award is the ledger row's own.
  For a visitor, the same awards are worked out from the answers under their cookie and the live rules, and are never paid:
  the page calls them what the round "would have earned" and invites them to register. `/api/answers` still pays after its
  reply (`after()`), so the page looks at the ledger up to five times (`src/components/RoundPoints.jsx`) and, if an award has
  not arrived, says the points will show on the dashboard shortly; it never guesses a number. Nothing is shown for a switched-off
  rule, a round that no longer pays, a question answered before (the first answer counts), or the
  admin preview and sample newspaper page (their questions carry their own answers and save nothing). Whether an answer is a
  first answer is decided by the server, not by the page's memory or the clock: `/api/answers` looks for an earlier answer to the
  question under the player's account (or, for a visitor, their cookie) before saving and replies `status: "first"` only for the
  first (`"before"`, `"unsaved"` when nothing was saved, `"unknown"` when the look failed; the answer is saved anyway). Answers a
  visitor gave before signing in are not "earlier": they join the account and are paid for the first time. A Retry after a lost
  reply (`retry: true`, sent by `PlayBoard`) that finds the first try's row from the last two minutes is the same attempt. So
  playing again, even after a reload, shows "no points this time", for players and visitors. When at least one answer of a play was
  a first answer, the end screen shows the whole round as the ledger holds it, so a reload partway through loses nothing. Registering from
  `/register` tells the page at once, moves the visitor's answers to the account and pays them (`src/lib/afterRegistering.js`, a
  POST to `/api/my-picks`, tried again if it fails), then tells the page again so the end screen looks again and shows the points as paid. A
  failed look at the ledger is tried again like a slow one and never hides what an earlier look showed. A new level is announced
  once, only when this round's points took the player over it (`levelMoment`: the level's starting points are at most their
  total and above the total before the round's paid points, both sent by `/api/points-earned`), so a level reached some other way, or
  before a reload, is never credited to the round. The browser keeps the starting points of the highest level it has been told
  about, per player, in `localStorage` (`pressplay.level.<player id>`), so it is announced once. Movement is only added under
  `prefers-reduced-motion: no-preference`, and the text sits in polite live regions. What Happens Next? says on locking what a
  right pick pays (the rule's points, when it is on); its points still arrive when staff record the result.
- **What Happens Next? picks earn points on the account (PP-108).** When staff
  record a result at `/admin/games`, `recordOutcome` saves it and then
  `payPrediction` (`src/lib/predictionPoints.js`) pays the `correct_prediction`
  rule's points to every registered player whose saved pick matches. Correcting
  a result compares what each player should hold for that game with what the
  ledger already gives and adds the difference: a negative row takes points back
  from players paid for the wrong option, and the right ones are paid. Nothing in
  the ledger is edited or deleted, so A to B and back to A shows +20, -20, +20.
  Recording the same result again changes nobody. Each row's award key counts the
  player's rows for that game, so the same step worked out twice (a retry, two
  clicks at once) is kept once. A player already paid keeps what they were
  paid if the rule's points change later. A switched-off rule pays nobody new
  but still takes back a wrong payment. The result is saved first: if the payment
  fails, it stays saved and the admin message says players were not paid (record
  the same result again to finish; a daily catch-up is a later ticket).
  Otherwise the message says how many players were paid and how many had points
  taken back. A visitor's pick joins the account the next time they answer an open
  question while signed in (the answers route), or as soon as they sign in on
  that browser: the page then posts to `/api/my-picks`, which moves the answers
  saved under that browser's visitor cookie to the account (`claimVisitorAnswers`,
  even for a question that has closed since: the pick was made while it was open)
  and `awardPlayer` pays any recorded result for them (every sign-in check
  then pays everything the player is owed, every game they answered and not only
  the ones on the page, so a payment that failed once is tried again, and
  `awardPlayer` reads the result again after paying and settles once more if staff
  corrected it meanwhile). A player paid late has the points dated the day the
  result was recorded (`resolved_at`), not the day they were paid. Only a pick made on the question as it is written now counts (`predictionKey`):
  staff editing the question or its options gives it a new key, so older picks are not
  paid, not shown, and keep points already given; once a result is recorded the wording
  and options are kept exactly as stored (only the date can change). Recording the same
  result again keeps its first `resolved_at`, so points are dated by the day it was first
  recorded. A pick saved after the question closed is refused and earns nothing. If two
  staff record different results at nearly the same moment, `recordOutcome` reads the
  result again after paying and settles once more, so the last result recorded is the one
  paid.
  **The server is the only place a pick is kept.** The browser keeps no copy of a pick,
  for a visitor or a player (older copies in local storage are removed when the page
  opens). `/api/answers` saves a pick (a visitor's under the random id in their cookie),
  and `/api/my-picks` (never cached, only theirs; `src/lib/myPicks.js`) reads it back:
  a signed-in player's picks, points and whole `correct_prediction` balance (`total`, so a
  question that left the page keeps its points), or a visitor's picks under their own
  cookie. A pick shows as locked only once the server holds it, so it is the same on any
  device a player signs in on. Every pick the page sends names the player it was made for
  (the `X-Expect-Player` header, empty for a visitor); if the sign-in has changed, the
  server answers 409 and saves nothing, so one person's pick is never saved as another's
  or as a visitor's, and the page says the sign-in changed. When someone signs in, the
  page posts to `/api/my-picks`, which moves the picks saved under that browser's visitor
  cookie to the account (`claimVisitorAnswers`, even for a question that has closed since:
  the pick was made while it was open) and pays everything the player is owed before it
  replies, so the next read of the total is complete (it waits for the payment at most
  8 seconds: the picks have moved by then, and a payment still running finishes after the
  reply). If that move fails the page says so,
  offers Retry and offers no lock until it works. Until the check of who is playing has
  finished (and while it cannot be read) the page offers no lock button, no points and no
  "you did not make a pick". Reads are numbered, and a slow old reply never replaces a
  newer one. After a reload the page shows how others picked on the player's newest pick.
  The same check (read, move the visitor's picks to the account, read again; one function,
  `src/lib/whnCheck.js`) runs on arrival, when someone signs in, and after a pick was
  refused because the sign-in changed. The results panel beside the page (`PlayBoard`)
  asks for its figures again when someone signs in: a visitor's last pick is first joined
  to the account and then asked for as the player who signed in
  (`src/lib/whnLastPick.js`), and a pick made for someone else is refused by the server
  and clears the panel, never leaving it on "Loading…". When a question has reached the
  day's limit of picks without an account, the reply says `full` and the page says that
  registering lets the visitor pick now.
  The page itself stays cached for five minutes and shared. A visitor's points are worked
  out by `/api/my-picks` (`visitorPoints`) from every pick saved under their cookie, so a
  question that left the page keeps its points; they are not stored. A pick a visitor
  made before the server saved picks (it lived only in that browser) is not carried over:
  it cannot be checked. The points shown come from the rule, read by the page, not a
  number in the code. No use is made of the old `predictions` and `prediction_picks`
  tables, and points that exist only in a browser are not copied to an account.
- **The welcome email (PP-141).** After a player registers and is signed in, `registerPlayer` sends them a short "your account was made" email (`src/lib/welcomeEmail.js`, through Resend's web address, in the shared look above). Sign-up stays instant (Dane chose this on 2026-12-29): the email proves nothing about the address and the player does not have to click anything. It needs the server-only settings `RESEND_API_KEY` and `MAIL_FROM`; without them nothing is sent. The send runs after the answer goes back (Next's `after()`) and gives up after 5 seconds, so a slow mail service cannot hold up the registration; a failed send is only logged (the error's name, never its message, since a pasted key could be in it) and never undoes or hides the registration. The email does not use the player's name: the address is unproven, so a typed name would let anyone have PressPlay email a stranger words of their choosing.
- **Login or Register in the header (PP-147).** When a signed-in player account is seen, `/api/player` sets a server-only cookie, `pp_known_player`, holding just `1` (no name, email or id; 365 days, renewed on each signed-in visit). `/api/player` replies `{ name, known }`, and the header (`PlayerNav`) shows **Login** (to `/login`) to a signed-out browser that is known, and **Register to Play** to one that is not. Signing out keeps the cookie. `pp_visitor` is not used for this, because anyone who answers a question gets it. Staff-only accounts never set it. A player already signed out when this shipped sees Login after one more sign-in.
- **The player dashboard (`/dashboard`, PP-128).** A registered player clicks their name in the header and
  sees their points, level (with a bar to the next one), current and longest streak, today's four games marked
  played or not, the predictions still waiting for a result, and their last five answers. A player with no answers and no
  points sees only a welcome that says what to play first (no cards of zeros). Signed out, it goes to sign-in and comes back. An account with no
  player profile (staff) gets a plain message, not an error. A failed read shows an error with a Retry button, never
  zeros. The page reads on the server (`loadProgress`, `src/lib/playerProgress.js`) for the signed-in player's own
  id only and takes no address or form input, so nobody can ask for another player's numbers; it is never cached and
  never indexed. The **total** is the sum of every row in `point_events` (negative ones too), read a page at a time so
  it is right above 1,000 rows. The **level** is the higher of the saved one (`profiles.top_level`) and the one the
  total earns. The **streak** is read from the same days the streak bonus counts (`earnedAwards` in
  `src/lib/pointsEarned.js` returns them as `runs`): one that ended yesterday is still alive today, one that missed a
  whole Mountain-time day shows 0. **The highest level reached is saved** (`src/lib/playerLevel.js`): whenever points
  are added (live play and the daily catch-up through `awardPlayer`, a recorded or corrected prediction result through
  `payPrediction`) the player's `top_level` is raised if their total has reached a higher level. This is checked on
  every run, also when a payment fails part way and when a re-run pays nobody new, and opening the
  dashboard saves one that is missing. The write only replaces an empty or lower level, so a correction, a changed
  ladder or two writes at once can never lower it. "Today's games" reads each type's newest published games with the
  limit its game page uses, and "waiting for a result" lists only published predictions (a retired one can no longer
  be given a result). The dashboard also shows the top five this week (see the leaderboard below), and the badges (PP-133, below). The
  addresses `/dashboard`, `/leaderboard` and `/how-points-work` are reserved so a built page cannot take them.
- **Badges (PP-133, `src/lib/badges.js`).** A badge is a measure and a target in `game_badges`. After points are saved (live
  play through `awardPlayer`, a recorded or corrected prediction result through `payPrediction`, and the daily catch-up)
  the check gives every active badge whose target is reached, to that player, once: `player_badges` has one row per player
  and badge, so running the check twice or at once gives it once. A badge is never taken away (a corrected prediction result,
  a retired game or a retired badge leaves it). A retired badge is given to nobody new. Measures are counted from the points
  ledger so they match the dashboard: finished rounds, perfect rounds, right answers, right predictions (an award taken back
  by a negative row does not count: its rows are added up and it counts only while the sum is above zero) and the longest streak
  (the very days the streak bonus uses). Decisions: a one-game badge counts only awards whose game still exists (a deleted
  game's awards lose their `game_id`, so they count toward all-games badges only, for both game badges alike); a round finished
  while its rule was switched off has no ledger row and so is not counted; a failed check is logged and never touches an answer
  or its points (the next catch-up gives the badge); a measure the code does not know is logged and skipped. The dashboard
  shows earned badges with their dates (Mountain time) and progress on the rest ("32 of 50"); the end of a round names a badge
  earned since the player's first answer to it, once per browser. The eight pictures are `public/badges/<picture>.svg`, each
  with a title and an alt text. There is no admin page for badges yet (Phase 3).
- **Settings (`/dashboard/settings`, PP-130).** A player changes their display name and leaves or rejoins the
  leaderboard (`profiles.leaderboard_hidden`; the leaderboard is `/leaderboard`, PP-131). One check serves registering and
  settings (`checkDisplayName` in `src/lib/playerAuth.js`): tidied spaces, 1 to 40 characters, never something that looks
  like an email address, and not already taken in any capitals. The page asks first (`nameInUse` in
  `src/lib/profileSettings.js`), and the database's unique index `profiles_display_name_unique` settles two saves at the
  same moment: the second player sees "That name is taken", and a registration that loses the race has its half-made
  account removed. A player can save their own name again, or change only its capitals. A player's own key can no longer
  write `profiles` at all (`grant update (display_name)` was removed), so every name goes through the server. A player
  with no saved name gets a neutral, free "Player 4821" at sign-in; the header shows a steady "Player NNNN" made from the
  account id when it has none. No part of an email address is shown as a name on the public site (the admin Players list,
  which staff alone see, still falls back to it). Between the merge and running `supabase/schema.sql`, the page works
  but a player's own key can still write a name straight to the database and two simultaneous saves are not stopped.
- **The leaderboard (`/leaderboard`, PP-131).** A registered player sees where they stand: **This week** first
  (Monday to Sunday), then **This month** and **All time**, with a link for each game (Daily News Quiz, Know Your
  City, Fact, Fiction, or Satire, What Happens Next?) or all games together. It shows the top 50 and, when the player is
  lower, their own row and place beneath. The top five this week also show on the dashboard, and "Leaderboard" is in
  the site menu. **Registered players only:** a signed-out visitor, or a staff account, sees an invitation to register
  and nothing else; the server does not even read the board for them, so the page and its source hold no name or
  score. The page sends **names and scores only**: no account ids and no emails. **The counting is one database
  function**, `leaderboard_standings` (`supabase/schema.sql`), so it is right above 1,000 awards; only the server's key
  may call it (the public and signed-in keys are refused). It adds up each player's `point_events` for the period by the
  award's own `day` (Mountain time, so a late payment belongs to the day it was earned, and the week and month turn
  over at midnight Mountain time in summer and winter), ranks by points, and a **tie goes to whoever reached the total
  first** (the day their newest award in the period was earned, then the time it was saved, so a late payment keeps the day it was earned). An award with no game (a deleted game's) counts under "All
  games" only. **Never listed, and leaving no gap in the places:** players who left in settings, staff (a `staff` row,
  or an address in `STAFF_ADMIN_EMAILS` that is not a self-registered player), blocked accounts, a profile with no
  name, and anyone whose total in the period is 0 or less. A player who left still sees their own total and a note
  that they are hidden, even with no points in the period (the page reads their choice from their profile, `loadViewer` in `src/lib/leaderboard.js`); one who is listed with no points in the period sees that, not a false place. Staff who also hold a player profile (an accepted invite keeps it) get the invitation, and nothing is read for them, on the page and on the dashboard. A failed read shows an error
  with Retry (and a short note on the dashboard, which otherwise still loads), never an empty board. Plain functions
  in `src/lib/leaderboard.js` (periods, the call, dropping ids). No prizes, profiles, teams, friends, per-newspaper
  boards or admin screen for removing a player (Phase 3). **This changes the live database:** run `supabase/schema.sql`
  after merging (safe to run twice). Until it is run, `/leaderboard` and the dashboard's top five show "could not
  read the leaderboard" with Retry, and everything else works.
- **Points, answers and How Points Work (PP-129).** The dashboard links to three more pages.
  `/dashboard/points` splits the total by kind of award and by game (each split adds up to the dashboard's total), then
  lists awards day by day, newest first (the newest 200; the totals count all). A correction is a minus with its
  reason. Awards whose game was deleted still count and sit under "A game that has since been deleted".
  `/dashboard/answers` lists the player's own saved answers, 20 to a page, newest first, each with their answer, the
  right one and the story link. The right answer comes only from rows the player has saved, so an unanswered question's
  answer is never in the page; an open What Happens Next? pick says the result is not in yet, and a rewritten question or
  deleted game is shown plainly as no longer markable. Both read on the server for the signed-in player's id only
  (`loadPoints`, `loadAnswers` in `src/lib/playerProgress.js`), are never cached or indexed, and a failed read is an
  error with Retry, never zeros. `/how-points-work` is open to everyone: it lists the switched-on rules and the level
  ladder as `game_rules` and `game_levels` hold them now (refreshed within five minutes, no code change), says that the
  first answer counts, that only the current round of a quiz or Fact, Fiction, or Satire pays (a What Happens Next? pick pays when its result comes in) and that points have no cash value and win no prizes. If the
  rules cannot be read it says so and shows no numbers. The site footer links to it.
- **Editing a question starts its count again.**
- The admin preview, the sample newspaper page and Vercel previews save nothing.

### Player Help (`/help`, PP-148)

A public page, no sign-in, with plain-language help for players. A topic list at the top jumps to eight sections on
the same page: getting started, the games, your account, points, levels, streaks and badges, your dashboard, the
leaderboard, community events and common questions. The games section is built from `src/lib/games.js` (name, how-to
line and link), so a new or renamed game cannot leave it out of date. The page types no award value or level
threshold; it links to `/how-points-work` for those. It is opened from a round "?" icon at the far upper right of the
site header (after the register or dashboard links; accessible name and tooltip "Help"). On a phone the icon stays in
the header beside the menu button instead of hiding in the menu. The address `help` is reserved in
`src/lib/sitePages.js`. The sample newspaper page still hides the header, icon included. No admin manual
here (PP-150), no search, and no screen for editing the help text.

### Publisher Manual (`/help/publishers`, PP-149)

A step-by-step manual for newspaper staff (editors) who already sign in to the admin, at `/help/publishers`
(`src/app/help/publishers/page.jsx`). It is reached from a "Newspaper staff who use the admin? Open the Publisher Manual" line at the top of
Player Help, which the header "?" icon opens; the page itself needs no sign-in, holds nothing private and is marked
not-for-search-engines. A topic list jumps to ten sections: signing in, a day's work, the Dashboard, Today's Five and
Newsletter Draft, Stories, Sources, Missed Stories and Reader Clicks, Games (checking, saving, publishing, results),
Train the AI, Pages, Community Events and Reader Questions, and common questions. It covers only the screens an editor may
open (`src/lib/staffRole.js`); Users, Players and Subscribers are named once as admin-only. It types no spending cap or other
number that changes. The address is covered by the reserved word `help`. The admin manual is described below, and the page is written
by hand, so a change to an admin screen's buttons needs a matching edit here.

### Admin Manual (`/help/admin`, PP-150)

A step-by-step manual for admins, at `/help/admin` (`src/app/help/admin/page.jsx`). It is reached from an "Admins: open the Admin Manual"
sentence in the staff line at the top of Player Help, which the header "?" icon opens; the page needs no sign-in, holds no real
person's name or email, no setting names and no live figures, and is marked not-for-search-engines. A topic list jumps to nine
sections: getting in, admins and editors, the Dashboard (including the admin-only boxes), a normal day, managing staff (Users,
including Accounts With No Access), managing players, newsletter subscribers, every other screen in menu order (each short, linking to the
Publisher Manual for full steps) and common questions. Every action that deletes for good carries a warning. The address is covered
by the reserved word `help`. The page is written by hand, so a change to an admin screen's buttons needs a matching edit here.

### The sample newspaper page (`/newspaper-demo`, PP-89)

What a newspaper editor is shown first: a made-up paper, the Prairie Junction
Courier, with an original story and a five-question quiz under it. It uses the
real quiz component, but no account is needed to play. The page hides
PressPlay's header and footer, says that the paper is made up, is not in the
menu and asks search engines to skip it. The story and questions are written
by hand in `src/lib/newspaperDemo.js`; a test checks that each answer is stated
in the paragraph its link points to.
The quiz sits in its own panel, in PressPlay's colour and not the paper's: a 1px
royal blue border (`#4169E1`), 25px corners and a very pale blue background.

### The sample results page (`/newspaper-demo/results`, PP-90)

What a newspaper would see about its game: players, finished, came back on
another day, went back to the story, opened the page, and players per day. It
shows two reports in one layout. The first is the real count from
`/newspaper-demo` over the last 30 days. The second is an example month whose
figures are invented, and the label sits beside them. If the database cannot be
read, the page says so and shows no zeros.

The counts come from `src/lib/gameEvents.js`: at most once per browser, day and
kind, and at most 1,000 rows per game per day. Browsers sending Global Privacy
Control, automated browsers and Vercel previews are not counted. No other game
is recorded yet; a quiz is recorded only when it is given a `track` name.

### The admin page (`/admin`)

Since #23 (29 November 2026) there is a second page, `/admin`, for whoever
runs PressPlay, not for the public (`src/app/admin/page.jsx`). It is
**read-only**: nothing on it changes anything. It lists the **highest-scoring
stories published in the last 48 hours, up to 50**, highest score first. Each
row shows the headline (linking to the publisher's page), the source, the
category, the attention score, and **how many different outlets cover that
story's event** (`src/lib/adminStories.js`; a story in no event counts as 1).
Search engines are asked not to list it.

**How every admin screen looks and behaves** (PP-80 to PP-85). Every screen
shares one set of rules, in PressPlay's own colours and font: a title row with
the screen's one main button at its right and at most one line of help under it;
buttons in four kinds (white, blue, green for Save, red for removing); a label on
every box; **one message strip** for every result; **one dialog** that asks
before anything is removed; and **one table** with sort buttons, search and a
heading row that stays put. A filter bar is always one row. The public site is
untouched. The rule-by-rule list, and the checks that keep it true, are in
`docs/ALPHIRE_UX.md`; no admin file may carry a `style` attribute.

**It is locked behind staff sign-in** (PP-45). Each person signs in at
`/admin/login` with their own email and password, through Supabase Auth; the
session is kept in a cookie (the `@supabase/ssr` package, using the public
visitor key `NEXT_PUBLIC_SUPABASE_ANON_KEY`, never the master key). A **Sign
out** button sits in the admin menu. The decision itself is in
`src/lib/adminAuth.js`:

- The Supabase settings missing: the admin stays shut and says "Supabase is
  not connected", so a forgotten setting never leaves it open.
- Not signed in: a redirect to `/admin/login`.
- Signed in: the person's **staff role** decides (PP-46, below). Accounts come
  only from an admin's invite (PP-47, below), and "Allow new users to sign up"
  in Supabase must stay off.

**Roles** (`src/lib/staffRole.js`, the private `staff` table). An **admin** can
do everything. An **editor** can open the dashboard, Stories, Games (and
approve a game) and Pages, but not Users. A signed-in account with **no role**
gets "Your account has no staff role." on every admin page and cannot approve.
An editor opening `/admin/users` gets "Admins only.", and the menu hides the
link. The first admin comes from the server-only `STAFF_ADMIN_EMAILS` setting
(emails, comma-separated, capitals and spaces ignored): anyone signed in with a
listed email is an admin even with no `staff` row. Empty or missing, nobody is
an admin by email and the admin stays shut rather than opening up. Approving a
game writes the approver's user id to `games.approved_by`.

**Games manager** (PP-48). `/admin/games` lists every row of `games`, of every
type (quiz, predict, poll, satire) and status (draft, approved, published,
retired), newest first, each with a title, a one-line preview, its story and
when it was drafted and published. The **Type** and **Status** filters are
links that set `?type=` and `?status=` on the address, so a filtered view can
be bookmarked. Each game has the buttons its status allows: **Publish** (draft
or approved to published; sets `published_at` and `approved_by`), **Unpublish**
(published back to draft, so it leaves the public site) and **Retire** (any
status but retired); Unpublish and Retire ask "Are you sure?". A button only
applies if the game is still in the status it was shown in; otherwise a plain
error shows and nothing changes. This is the one publish path
(`src/lib/adminGames.js`); the dashboard's "Drafts waiting" counts the
signed-in person's newsroom's drafts.

**Each newsroom's games** (PP-136). Staff see, edit, publish, unpublish, retire
and record results for only their own newsroom's games, and the dashboard's
Drafts Waiting, Results Due and Games Published Today count only those. The
newsroom is worked out on the server from the person's staff record, never from
the page or a form; every function in `src/lib/adminGames.js` takes it as a
required argument and throws when it is missing, and every write names it in the
update itself. Another newsroom's game, opened by its address or changed by
force, answers "does not exist". A hand-written quiz is saved to its writer's
newsroom. **Publishing is held for any newsroom but the first:** the public
pages show the newest published game whoever made it, so a second newsroom's
quiz would replace the first's; Publish answers "Your newsroom has no page for
readers yet, so its games cannot be published." until readers have a way to
reach each newsroom's games (no ticket covers that yet). The page builder's game
picker lists the first newsroom's published games, on purpose.

**Editing a drafted game** (PP-50). A game's title in the list opens
`/admin/games/<id>`, a form for fixing the AI's draft before publishing: a
quiz question's wording, options, right answer and explanation (or a headline
quiz's blanked headline, answer and wrong options), a predict question's
options and answer date, a poll's question and choices, and the text of a
satire round's invented headlines. Only what is there is edited (no adding or
removing), and what the drafter keeps for itself (source, link, model, a
headline's kind, the real headlines) is left as it was. **Only a draft or
approved game can be saved**: readers may have played a published one, and a
changed answer would change their score, so a published or retired game shows
"Unpublish it first to edit it." Save checks the sign-in and role itself, then
`editGame` in `src/lib/adminGames.js` checks the contents (no empty question,
two or more different options, a right answer that points at one of them, an
explanation not emptied) and reads the row back after writing; a refusal says
what is wrong in plain words, e.g. "Question 2 has no right answer.", and
writes nothing. The same page has the Publish button. **Publish waits for Save** (PP-118): while any field differs from the saved copy (text or Right Answer; putting it back counts as no change), Publish and Approve and Publish are off with "You have unsaved changes. Save them first: publishing works on the saved copy.", and come back after a good Save, including one saved but not kept as AI feedback; the Games list's buttons are unchanged.

**Train the AI** (PP-111, modelled on StarCaster's Outreach Wizard). Under a
game the AI drafted, **Rate This Game** lists each question or headline with
**Good** and **Needs Work**; after either, staff can tick reasons and leave a
note. Saving an edit to an AI draft counts as feedback too, and an edited
question is not rated, since the words are no longer the AI's. After every five
new pieces of feedback on a game, Claude turns the newest 60 into at most six
one-sentence lessons. Each must name the feedback behind it or it is dropped,
and the "From 3 rated Needs Work" line is counted by the code, not written by
the AI. `/admin/train` (admins and editors) shows the games waiting for a
rating and each game's score; `/admin/train/<drafter>` shows its lessons, where
staff can turn one off, reword it, delete it, write their own (for one game or
all) or press **Update Lessons Now**. An update replaces only suggestions nobody
has reworded or turned off.
**Each newsroom drafts its own games** (PP-137). Every drafter works for one named
newsroom (`newsroomId` is required; leaving it out fails the run, never newsroom 1):
its lessons, its own "already drafted today" check (and, for What Happens Next?, its
own "already drafted" and "no decision" memory), the `newsroom_id` on every game it
saves, and its own $10 budget. A newsroom that fails or reaches its cap never stops
another. The timer's address `/api/cron/drafters/<name>` runs the first newsroom itself
and sends one request to the same address, `?newsroom=<id>`, for each other newsroom
(`src/lib/drafterNewsrooms.js`), so each run has its own 300-second limit; with one
newsroom no extra request is sent. The request goes to the site's own address from the
server's environment, never from the incoming request, and `CRON_SECRET` goes nowhere
else. A newsroom whose run could not be started is recorded as failed in `drafter_runs`.
Draft Now drafts for the signed-in person's newsroom. The seven scripts take
`--newsroom <id>` (the first newsroom when left out) and print which one they used.
All newsrooms still draft from the same stories PressPlay collects, which for local
games are Denver-area outlets; a paper in another city needs its own sources first.
Every drafter, on its timer, by Draft Now or by its script, follows the lessons
that are on (20 at most, staff's own first). The rules on accuracy, neutrality
and tone always outrank them. If the lessons cannot be read, nothing is drafted
and the run says why. A lesson update is booked in `ai_spend` like any other
call (purpose `game_lessons`) and counts toward the $10 monthly cap of the newsroom whose lessons they are
(PP-135: each newsroom has its own).

**Each newsroom's feedback and lessons are its own** (PP-126). The server finds
the signed-in person's newsroom from their `staff` row (`staffOf` in
`src/lib/staffServer.js`); an admin who is one only through
`STAFF_ADMIN_EMAILS` has no row and counts as the first newsroom. The newsroom
never comes from a page or a form, and if it cannot be read the page says so
and shows nobody's feedback. Ratings, edits, scores, the "Waiting for Your
Rating" list, lessons (adding, the duplicate check, editing, switching,
deleting, updating) and the "every five pieces of feedback" count all stay
inside one newsroom. Two newsrooms can each have a lesson with the same words,
and another newsroom's lesson, found by its id, is answered like a deleted one.
A lesson for "all games" means all of that newsroom's games: no lesson is
shared between newsrooms. The count and the "last updated" line of a newsroom's
update are found in `ai_spend` by `event_key`, which has no newsroom: the first
newsroom keeps the bare game name (`local-quiz`), any other has its number in
front (`2:local-quiz`). A game of another newsroom shows no ratings and no
lessons used, a rating of it is refused, and an edit to it is not kept as
feedback for either newsroom. A draft follows the lessons of the newsroom its
game belongs to (see "Each newsroom drafts its own games" below). Every function
that reads or saves feedback or lessons takes the newsroom as a required
argument (`needNewsroom` in `src/lib/newsrooms.js`); leaving it out is an error,
never newsroom 1. Still open: an invited person lands in the first newsroom, so
staff invitations must name a newsroom before a second one gets staff accounts.
The rules are in `src/lib/gameFeedback.js`, `src/lib/gameLessons.js` and
`src/lib/newsrooms.js`.

**Today's Five** (PP-52). `/admin/today` (admins and editors; "Today's Five" in
the menu, right after Dashboard) is where a person chooses the day's five
stories. It shows five numbered slots, each a list of the `top` stories
published in the last 48 hours, newest first, with source and how long ago; a
slot starts on its saved story. **Save** checks the sign-in and role itself,
looks up each story's real publication time in the database, runs `checkPicks`
(exactly five, no story twice, each within 48 hours) and, only if that passes,
replaces today's rows in `todays_five` (today is the Mountain-time day), then
reads them back and compares. A refusal lists every problem in plain words and
writes nothing; a failed write puts the earlier picks back. Saved stories are
kept past the 14-day clean-up. The public home page does not read the table
yet. The rules are in `src/lib/adminTodaysFive.js`.

**Sources** (PP-55). `/admin/sources` (admins and editors; "Sources" in the menu
after Stories) is a read-only list of every feed in `data/feeds.json`, in the
file's order: outlet, category, whether full copy is allowed, how many of that
outlet's stories were added in the last 24 hours, and when its newest story was
published (Mountain time, or "none yet"). A feed with nothing added in 24 hours
is highlighted and marked "Quiet: nothing new in 24 hours", so a feed that has
stopped publishing stands out. It only reads stored stories (no fetch errors
from the ingest run); a failed read shows "a query failed" naming the step. The
rules are in `src/lib/adminSources.js`.

**Missed Stories** (PP-96). `/admin/coverage` (admins and editors; "Missed Stories"
in the menu after Sources) answers one question: which news events did the other
local outlets run in the last 48 hours that the outlet I pick did not? The
picker lists the feeds in `data/feeds.json` whose category is `loc`, read from
the file, and the choice rides in the address (`?outlet=Denverite`). An event is
listed when at least one other local outlet has a story on it from the last 48
hours and the picked outlet has no story on it at all, of any age. National feeds
never count, and a story staff hid from the public site still does. Each row
shows the headline of the first other outlet to run it (linked), every other
outlet that ran it, how many, and when the first ran it in Mountain time; most
outlets first, then newest. The page says plainly that it only knows what each
feed carried and matches by wording, warns when the picked outlet has no stored
story from the last 48 hours, and counts recent stories with no event yet, which
it cannot compare. Read-only; the rules are in `src/lib/adminCoverage.js`.

**Newsletter Draft** (PP-98). `/admin/newsletter` (admins and editors; "Newsletter
Draft" in the menu after Today's Five) turns today's saved Today's Five (the
Mountain-time day) into an email draft: a subject (`Today's Five: ` and the
headline in the lowest filled slot), a short introduction with fixed wording that
names the day, and each story's headline, snippet, outlet and a link to the
outlet's own article, in slot order. Staff can edit the subject and introduction;
the preview follows as they type, and nothing is saved, so a reload brings back
the starting wording. "Copy as Email HTML" puts the markup on the clipboard as
both formatted HTML and plain text (an email editor takes the formatting, a plain
text box takes the code); "Copy as Plain Text" gives the same words with each link
written out. The subject is in neither copy, since mail services keep it in a box
of their own. If the browser refuses, the strip says so and the text is shown to
copy by hand. A picked story staff have since hidden is left out, and the page
says how many; a day with no picks says so and links to `/admin/today`; a failed
read shows its own error. Headlines, snippets and outlet names come from outside
feeds, so all are escaped, and only `http` and `https` addresses become links. It
only reads: PressPlay sends nothing and writes nothing. The wording and markup are
in `src/lib/newsletterDraft.js` (inline styles live there, as email needs them).

**Reader Clicks** (PP-97). `/admin/clicks` (admins and editors; "Reader Clicks" in
the menu after Missed Stories) shows how many readers PressPlay sent to each
outlet in the last 30 days: the total, a table of outlets (clicks and how many of
its stories were clicked) and a searchable table of stories (headline, outlet,
clicks, day of the last click), most clicks first. A click is counted when a reader
follows "Read the source" on the home page, or a headline in a Latest Headlines
block on a published page (`StoryLink`); games, Today's Five, buttons, the sample
page and the admin screens, the page preview included, never count. One click is
one browser, one story, one Mountain-time day. The private table `story_clicks`
keeps only the day, the random browser id (the same one the sample quiz uses), the
story's permanent feed id (`guid`), and its outlet and headline copied at click
time, so the count outlives the story's 14-day deletion; it has no link to
`stories`. The browser sends only the story's number and its id to
`/api/story-clicks`; the database function `save_story_click` looks the story up
(an unknown or hidden story saves nothing), enforces the 1,000-a-day limit under a
lock, and saves. Same-site requests only; browsers sending Global Privacy Control
or automated, and Vercel preview copies, are left out. The link always opens the
article, counted or not. A failed read shows "Query Failed", never zeros, and the
page says when a day hit the limit. Rules: `src/lib/storyClicks.js`.

**Users and invites** (PP-47). `/admin/users` (admins only) lists every staff
member with email, role, and state (**Invited** until their first sign-in, then
**Active**). An admin can **invite** an email as admin or editor (Supabase's
invite email, plus a `staff` row with the chosen role), **change a role**, or
**remove access** (deletes the `staff` row; their account stays but every admin
page refuses them). An admin cannot remove or demote themselves, and the last
admin cannot be removed or demoted. Each action checks for an admin itself and
reads its write back (`src/app/admin/users/actions.js`; the rules are in
`src/lib/staffUsers.js`). The invite link opens `/admin/register`, the only
admin address open without a session besides `/admin/login`: the person types a
password twice, the link is confirmed with Supabase (`verifyOtp`) when they
send it, and they land in `/admin`. A missing, used or expired link shows "This
invite link is not valid any more. Ask an admin to invite you again." and no
form. There is no open sign-up.

Two Supabase settings are the owner's, in the dashboard (Authentication):
1. **URL Configuration, Redirect URLs:** add `https://<the site>/admin/register`
   (and the Vercel preview's, to test).
2. **Email Templates, Invite user:** paste in the whole file `supabase/email-templates/invite.html` (PP-143).
   Its button link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite`, so the page receives the token the register form needs.
   Suggested subject: "You are invited to PressPlay Today".
3. **Email Templates, Reset password:** paste in the whole file `supabase/email-templates/reset-password.html` (PP-143).
   Its button link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. Suggested subject:
   "Choose a new password for PressPlay Today". The same email goes to a player who lost a password and to someone
   offered a staff role who already has an account, so its wording names neither.

**The look of the three emails (PP-143).** The welcome email and the two Supabase templates share one layout,
`src/lib/emailLayout.js`: the logo (`public/email-logo.png`, a PNG copy of `logo.svg` because Gmail does not show SVG,
loaded from `https://app.pressplay.today/email-logo.png`, so it appears once the site is deployed), a heading, short
text, one royal-blue button, a note and a footer, in the public site's colours. It is a table layout with styles on
each element and system fonts, and reads at phone width and with images blocked (the alt text "PressPlay Today" shows).
The two template files are written from the layout by `node scripts/write-email-templates.mjs`; a test fails if a
file no longer matches it. Changing a template file here changes nothing in Supabase until it is pasted in.

**Lost password (`/reset-password`, PP-140).** `/login` has a "Lost Password?"
link. With no link in the address the page asks for an email and sends
Supabase's reset email (`resetPasswordForEmail`, redirecting back to this
page). The wording of the reply is the same for an address with or without an
account (Supabase does extra work for a real account, so the reply time may
still hint at it; even Supabase's 60-second wait
between emails to one account, or a failed send, gets the normal reply and is
only logged on the server; "could not be sent" shows only when Supabase is
unreachable, answers 502/503 or a Cloudflare 52x error, or the visitor limit hits; a 504 or 524 timeout still gets the normal reply, because Supabase times out only on a real send); sending is limited to 5 requests per
visitor per 10 minutes. With `?token_hash=...&type=recovery` the page shows the
new password twice. The link is confirmed (`verifyOtp`) only when the form is
sent, so a mail scanner opening it does not use it up, and a short or
mismatched password does not either. If Supabase refuses the password (the old
one again), the same browser can try another for 10 minutes without a new
email (the retry cookie holds the account and a hash of that one link, so no other link can use it; `openRecoveryLink` in `src/lib/staffUsers.js`, shared with
`/admin/accept`). On success the account's other sign-ins end, this one stays,
and `/games` opens. A reset changes only the password, never a staff role, a
waiting staff offer or the player mark; it works for staff accounts too. A
passing Supabase fault while the link is checked keeps the form on screen with
"press Save New Password again" instead of calling the link dead. Asking for a
reset replaces the account's email link, so a staff offer email not yet opened
stops working ("This invite link is not valid any more"): the offer stays on
the account, but an admin must invite that person again.
Registering with a taken email says no new account was made and the typed
password was not saved, with links to sign in and to reset.

Two more Supabase settings are the owner's (Authentication):
1. **URL Configuration, Redirect URLs:** add `https://<the site>/reset-password`.
2. **Email Templates, Reset password:** staff offers use this same email, so
   its wording must suit both. The link is
   `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>`.
   Also check that custom SMTP is on: Supabase's built-in sender is for
   testing, is tightly limited and may deliver only to team members.

The session is checked twice. First by the **Proxy** (`src/proxy.js`): a gate
Next.js runs before a page, set to run **only on `/admin` addresses**, which
redirects before the page does any work and refreshes the session cookie. The
homepage and the cron addresses never pass through it. Then every admin page
(`src/app/admin/gate.jsx`) and the Approve action check again themselves
(Approve refuses with "Sign-in required." or, for a role that may not
approve, a plain message), so the admin stays shut even if
the proxy ever stopped covering an address.

**Pages** (PP-49). `/admin/pages` lists every page (title, address, status,
last changed) and makes a new draft from a title and an address. The address may
use only lower-case letters, digits and single dashes, may not be one the site
already uses (`admin`, `api`, `know-your-city`, `login`, every other folder in
`src/app`; the list is `RESERVED_SLUGS` in `src/lib/sitePages.js`, and a test
fails if a new folder is missing from it), and may not belong to another page.
A page's editor (`/admin/pages/<id>`) edits the title, the address and the
blocks: **heading**, **text** (plain text; a blank line starts a paragraph; no
HTML is stored or shown) and **button link** (a label and an address that is a
path on this site starting with `/`, or `https://`; anything else is refused).
Two more blocks show live content (PP-51): a **game card** names one
*published* game (the editor lists only those; saving refuses any other) and
shows its type, its title and, for Know Your City, a Play button to
`/know-your-city` (a game with no public page yet shows without a button; a
game retired or unpublished since is left out silently); **latest headlines**
shows the 1 to 10 newest stories (default 5), optionally of one category, each
headline linked to its source with the source and time. Both are read fresh
each time the page is drawn (public pages: at most every 5 minutes).
**Preview** on a page's editor opens `/admin/pages/<id>/preview`: the saved
page through the same renderer the public uses, draft or published, for
signed-in staff only, under a line saying "Preview: draft, not public yet" or
"Preview: published at /<slug>".
A sixth block, **Ask the Newsroom** (PP-99), shows a form where a reader sends
a question or story idea: a heading (starts as "Ask the Newsroom", up to 200
characters), an optional introduction (up to 500), then Your Question or Story
Idea (required, up to 1,000), Name (optional, up to 80) and Email (optional, up
to 254, checked for shape). One line says only the newsroom sees it and nothing
sent is published. The form sends from the reader's browser to `/api/questions`
(so the cached page holds nothing personal) and a thank-you replaces it; a
failure shows a plain message and keeps everything typed. The server checks
every rule again, refuses requests from other sites and any page address that is
not a published page carrying this block, and accepts at most 200 questions a
day across the site (counted and saved in one step by `save_reader_question`)
and 5 in 10 minutes from one internet address (held in the server's memory only,
never saved). A hidden trap field gets the ordinary thank-you and saves nothing.
Nothing a reader types is written to a log. In the admin's page preview the form
shows but cannot be sent, and a Vercel preview copy of the site saves nothing
and says so. The rules are in `src/lib/readerQuestions.js`.
**Community Events** (`/admin/events`, admins and editors; the menu link
follows Pages) lists every event people sent in from the Events page (below):
title, when, place, description, link, received and status (Waiting, Approved or
Declined), with a search box, Waiting first and then the soonest. Each row has
Approve and Decline buttons (the one for the status it already has is off). A
decision can be changed later, so declining an approved event takes it off the
public page; each decision is read back after saving, and a failed read or write
shows an error, never an empty list. What people typed is shown as plain text.
There is no staff add form, no editing and no delete.
**Reader Questions** (`/admin/questions`, admins and editors; the menu link
follows Pages) lists what was sent, newest first: question, name, email, page,
received and status, with a search box. Each row's status list sets New,
Following Up or Closed (read back after saving, and changeable again). A failed
read shows "Query Failed" with the step named, never an empty inbox. There is no
alert to staff, no reply from the admin, and no delete: questions stay until a
later ticket decides how long to keep them.
A seventh block, **Newsletter Signup** (PP-101), shows a heading (starts as
"Get Our Newsletter", up to 200 characters), one Email box (required, up to 254,
checked for shape), a consent sentence (required, up to 300 characters; starts
as "By signing up, you agree that we may email you our newsletter. You can ask
us to stop at any time."; a page cannot be saved without it) and a Sign Up
button. The form sends from the reader's browser to `/api/subscribe`, along with
the sentence it showed, and a thank-you replaces it; the thank-you promises no
confirmation email, because none is sent. A failure shows a plain message and
keeps the address typed. The server checks every rule again and saves the
address only if the page is published, carries this block, and the block's
sentence is the one the reader saw (if staff changed it in between, the reader
is asked to reload). It refuses requests from other sites; accepts at most 500
new addresses a day across the site (counted and saved in one step by
`save_newsletter_subscriber`) and 5 tries in 10 minutes from one internet
address (held in the server's memory only, never saved). Each address is kept
once whatever its capital letters: signing up again leaves the first row
unchanged and shows the same thank-you, even on a full day, so the form never
shows who is on the list. A hidden trap field gets the ordinary thank-you and
saves nothing. No email address is written to a log. In the admin's page preview
the form shows but cannot be sent, and a Vercel preview copy of the site saves
nothing and says so. The rules are in `src/lib/subscribers.js`.
An eighth block, **Sponsor Message** (PP-102), shows a paid message. Staff fill in
a Business Name (required, up to 80 characters), a Message (required, up to 300,
plain text), a Link (required, a full `https://` address; a path on this site is
refused) and a Start Date and End Date (both required, real calendar dates, the
end not before the start; one day is allowed). Readers see the words "Paid
sponsor" (staff cannot edit or remove them), the business name, the message and a
link reading "Visit" and the name, marked `rel="sponsored"`. Both dates count, in
Mountain time: it runs from midnight at the start of the Start Date until midnight
at the end of the End Date. The dates are kept and compared as `YYYY-MM-DD` text.
A built page is drawn fresh on every visit, and the server leaves a message out
when it is not running, so an ended message is never sent to a reader (scripts on
or off), and a new one starts on its Start Date. This works with or without the
server key. No click, view or reader detail is
recorded. A finished message never blocks an edit: saving checks only the block's
own rules, not today's date. The admin preview shows the message whatever the date,
with a staff-only line giving its dates when it is not showing to readers. The
rules are in `src/lib/sitePages.js`.
**Subscribers** (`/admin/subscribers`, admins only; the menu link follows
Players; an editor sees no link and is refused the page, the removal and the
download) lists the signups newest first: email, signed up, page and consent
wording, with a search box. **Remove** asks first, naming the address, deletes
the row for good and reads the table back; that person can sign up again later
(a removed address stays in the Mini's nightly backups until they age out).
**Download CSV** (`/admin/subscribers/export`, which checks the admin role
itself) gives every subscriber, not just the rows a search is showing: email,
signed up (Mountain time), page and consent wording. Quotes, commas and line
breaks are quoted, and a cell starting with `=`, `+`, `-` or `@` gets an
apostrophe first so a spreadsheet never runs it as a formula. Both the list and
the download read every page of 1,000 rows; a failed read shows an error (or no
file), never an empty list or a short file. There is no import, no editing and
no email sending.
Each block can move up, move down or be removed; **Save** checks everything
again on the server and reads the row back, and refuses if someone else saved
first. **Publish** puts the page at `/<slug>` inside the site's header and
footer (`src/app/[slug]/page.jsx`, drawn by `src/components/PageBlocks.jsx`);
**Unpublish** makes it show "Page not found" again. The public address reads
with the public key, so the database itself hands out published pages only. It
refreshes at most every 5 minutes and right away after a save or publish. The
real pages of the site always win over a built page.

There is no player sign-in yet and no game.

---

## 4. The design mockups (`prototypes/`)

Three self-contained web pages, opened straight in a browser with no setup:

| File | What it shows |
|---|---|
| `prototypes/pressplay-homepage.html` | The intended homepage: the headline banner, "Today's Five" stories, a playable five-question daily quiz with a score and shareable result, a "What happens next?" prediction, and a pitch to publishers. |
| `prototypes/pressplay-directory.html` | A directory of the day's most viral stories, each one playable. |
| `prototypes/pressplay-story.html` | A single story's page (a sample city-council transit story) with its quiz, a prediction, and related stories to play. |

They are **clickable mockups only**. Their stories and questions are made up
and written into the files; they do not read the database or talk to the real
app in any way. They are the design target for the game and sign-in work.

---

## 5. Tech stack and setup

| Piece | Role |
|---|---|
| **Next.js 16** with **React 19** | The website and its server-side code (the homepage, the admin page and its proxy, and the cron addresses). |
| **Supabase** | The database (and, later, player sign-in). |
| **Vercel** | Hosting, plus the 20-minute cron job. |
| `rss-parser` | A small ready-made **package** (code library) that reads RSS feeds. |
| **Node.js** | Runs the command-line tools. |

All of these are listed in `package.json`.

### Settings (environment variables)

Settings that differ per computer, including passwords, are kept out of the
code in **environment variables**. `.env.example` lists them with placeholder
values; a real copy, `.env.local`, is never committed (the repository is
public). The six names:

| Name | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | The database's web address. Not secret. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase's public "visitor" key, meant for code running in a visitor's browser. |
| `SUPABASE_SERVICE_ROLE_KEY` | The database's **master key**: server only, never shown to a browser. `src/lib/supabaseAdmin.js` uses it to connect. |
| `CRON_SECRET` | The password the 20-minute cron job sends. |
| `STAFF_ADMIN_EMAILS` | Server only. Emails (comma-separated) that count as admin before any `staff` row exists (PP-46). Empty or missing: nobody is admin by email. |
| `ANTHROPIC_API_KEY` | The key that lets the server call Claude for fact sheets and game drafts. Server only, secret. |

`.env.example` also warns against putting a comment on the same line as a
value: Vercel's settings screen keeps the comment as part of the value, which
once broke the master key.

### The "done" check

`npm run build` builds the whole site and fails if anything is broken.
`npm run verify` runs that build, then the app's own tests (`npm run
test:app`, the `*.test.mjs` files in `src/`), then the work loop's own tests; it is the
check GitHub runs on every pull request (a **pull request** is a proposed
change, reviewed before it joins `main`, the live copy of the code).

---

## 6. The copyright rule

The rule changed on 9 November 2026 (PP-3), on Dane's decision, because
PressPlay is being built for the news outlets that own the stories.

- **Published** (the site, the public API, games shown to players): **only
  the headline, a short snippet (at most 280 characters), the facts, the
  source's name, the publication time, and a link to the original.** Never
  the full article and never images. Every story is credited and links out to
  its publisher.
- **Stored privately:** full article text, only from outlets that have said
  yes, in the server-only `story_bodies` table, for 30 days (see "Full copy,
  kept private" in section 1).

Games are to be built from facts in the story, always credited and linked.
The rule is written in four places: the database design
(`supabase/schema.sql`) states it in its opening comment, and three carry a
warning marker, the README ("do not weaken"), the ingestion code
(`src/lib/ingest.js`, "do not change casually") and the full-copy code
(`src/lib/fullCopy.js`, "do not weaken casually"). The README adds: check
each publisher's RSS terms before going live, and remove any feed a publisher
asks to be removed.

**Tone of the games** (PP-88, `src/lib/gameTone.js`). No game is drafted from
a death, a violent crime, a war or a tragedy: such stories are removed before
the AI is asked, and the AI is told to prefer lighter subjects. The news
lists still show every story.

---

## 7. The work loop

Changes to PressPlay are made through a ticket system (the **tracker**,
running on the Mac Mini) and a spec, build and review loop of agent sessions,
with Dane approving every merge. The `loop/` folder is that loop's ticket
tooling, copied from Spirality and never edited here. How it all works is in
`docs/LOOP_ENGINEERING.md`.

---

## Observations (found while checking, not fixed)

These are notes, not changes; each would be its own ticket.

- **The public "visitor" key is not used yet.** No code reads
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`; the homepage reads stories with the server's
  master key. It will matter once pages run in the visitor's browser.

---

## Not built yet

Everything below is planned in the README and the business documents in
`docs/`. **Only the first item has been started**, and only its first half.

1. **Editorial queue**: the list of today's top stories now exists (the
   `/admin` page, section 3). Still missing: an editor picking
   "Today's Five" from it.
2. **AI game drafting**: sending a chosen story's headline, snippet and link to
   an AI model to draft quiz questions, saved as drafts in the `games` table.
3. **Approval and publishing**: an editor reviews and edits the draft, then
   publishes it. Nothing goes live without a person approving it.
4. **The play screen**: the quiz itself, with streaks, points and the
   shareable result card shown in the mockups.
5. **Sign-in**: email or magic-link sign-in through Supabase, connected to
   the `profiles` table.

Also named in the Phase One plan (`docs/PressPlay-Strategy-and-Phase-One-Plan.docx`)
and not started: the daily "What happens next?" prediction, a newsletter
signup, topic filters, a trend signal for spotting fast-rising stories, and
analytics (measuring visits, completions, shares and clicks through to the
original articles).

Which game to build first: `docs/TOP_3_GAMES.md` weighs every game idea in the
planning documents and ranks the top three (Daily News Quiz, What Happens
Next?, and Fact, Fiction, or Satire), with the reasons.
