# The top three game ideas, and why

*Written 4 December 2026 for PP-27. Every game named here comes from one of the
four planning documents in `docs/`. Nothing new was invented.*

The four documents name well over a hundred games, formats and features
between them, counting repeats. This report picks the three that should come
first, explains why, and then lists every idea it looked at, so nothing was
quietly left out.

## How the ideas were judged

Five tests, all taken from the documents themselves:

1. **Quick and obvious.** Playable in 2 to 7 minutes, and "the reader should
   understand how to play within seconds" (The News Arcade).
2. **Brings people back every day.** A streak to keep, or a result to come
   back for tomorrow.
3. **Built from the day's real news,** with every answer credited and linked
   to the original story (`docs/OVERVIEW.md`, section 6). This is what makes
   PressPlay different from a generic puzzle site, and the click back to the
   story is "the single statistic that sells publishers" (Strategy and Phase
   One Plan).
4. **Suits the newspaper reader** the documents describe: someone who likes
   current events, wordplay, local knowledge and learning something, and
   wants a game that feels "intelligent, rewarding, and relevant," not childish.
5. **Can be built on what exists today.** PressPlay already collects and ranks
   stories into its database, and its `games` table (the place games will be
   stored) already allows four kinds of game: **quiz, prediction, poll and
   satire**. A game that fits one of those needs no new foundations. A game
   that needs old photographs, a newspaper archive, maps or live sports scores
   needs material PressPlay does not have yet.

## The top three

### 1. Daily News Quiz

**Where it comes from:** all three of the longer documents. The News Arcade
(first game in "Today's News" and first in its recommended launch five), the
Business Plan (first in the Game Catalog, section 6.1, and in the launch list,
section 12.2), and the Strategy and Phase One Plan (named in the Phase One
build).

**What playing it is like:** five to seven multiple-choice questions about
today's biggest stories, done in a couple of minutes. After each answer you
see a one-line explanation and a link to the story it came from. At the end
you get a score and a shareable result card, in the spirit of Wordle.

**Why it is first:** it passes every test. Anyone understands a quiz
instantly; a new one every morning builds a streak; every question is a fact
from a real, linked story, so it sends readers to the journalism; and it is
the `quiz` kind the database already holds, fed straight from the stories
PressPlay already ranks. It is also the game every document agrees on, and
the homepage mockup in `prototypes/` already shows it working. If PressPlay
ships only one game, this is the one.

### 2. What Happens Next?

**Where it comes from:** The News Arcade ("Today's News"), the Business Plan
(the Game Catalog's Predictions list, section 6.2, and the launch list), and
the Strategy and Phase One Plan, which calls it "the return-visit engine."

**What playing it is like:** you read the start of a developing story (will
the council pass the budget, will the strike end this week) and pick what you
think happens next. The answer comes out tomorrow, and you come back to see
if you were right and collect your points.

**Why it is second:** it is the strongest reason to return of anything in the
documents. A quiz is finished when you finish it; a prediction leaves you
with a question you want answered tomorrow. It takes seconds to play, is tied
to a real story, and fits the `predict` kind the database already holds (there
are already tables for predictions and players' picks). It ranks below the
quiz only because it needs one more thing built: a way to record the real
outcome the next day and award the points. The Strategy plan also warns that
predictions with points or prizes sit near contest law, so they should be
played for points only, with no prizes, until a lawyer has looked.

### 3. Fact, Fiction, or Satire

**Where it comes from:** The News Arcade ("Today's News" and the launch five),
the Business Plan (Game Catalog, section 6.1, and the launch list), and the
Strategy and Phase One Plan, which names it "game two."

**What playing it is like:** you are shown a headline and decide whether it is
real, false or satire (a made-up joke story). Then you see the answer, and
for the real ones, a link to the actual story. A round of a handful of
headlines takes a minute or two.

**Why it is third:** it is the most fun of the news games, a little
surprising every time, and it teaches readers to spot fake and misleading
news, which the Strategy plan points out could also win grants from
journalism and civic-education funders. It fits the `satire` kind already in
the database, and the real headlines come straight from PressPlay's stories.
It ranks below the first two because the fake and satire headlines must be
written and checked by a person every day, and a careless one could mislead
someone, so it costs more editing than a quiz.

## Close runners-up

- **Guess the Year** (The News Arcade, Business Plan): instantly fun and loved
  by the documents' older readers, but it needs old headlines, prices and
  photos, and PressPlay has no archive yet.
- **Sports Predictor** (The News Arcade, Business Plan): a great reason to come
  back, but it needs sports scores and only suits sports fans; What Happens
  Next? does the same job for every reader.
- **Name That Landmark** (The News Arcade, Business Plan; called "Local Landmark
  Challenge" in The News Arcade's launch list): the best local game, but it
  needs photographs of each city's landmarks, which only a local newspaper
  partner can supply.
- **News Connections** (Business Plan; "Connections-style word groups" in The
  News Arcade): a proven daily habit, but its link to the news is weak, so it
  sends few readers to the stories.
- **Editor for a Day** (The News Arcade, Business Plan): clever and fits the
  journalism theme, but it takes longer than a few minutes and is harder to
  explain in seconds.

## Every idea considered

Some ideas appear under slightly different names in different documents; both
names are kept here.

### From The News Arcade (`The-News-Arcade.docx`)

- **Today's News:** Daily News Quiz; Fact, Fiction, or Satire; What Happens
  Next?; Who Said It?; Headline Hero.
- **Local Community:** Know Your City; Name That Landmark; Then and Now; Local
  Menu Mystery; Neighborhood Battle; Local Legend; Map Challenge.
- **Newsroom and Journalism:** Editor for a Day; Reporter Challenge; Source
  Check; Newsroom Deadline; Caption This; Find the Correction.
- **History and Archive:** Guess the Year; This Day in Local History; Front Page
  Time Machine; What Did It Cost?; Complete the Headline; Archive Detective.
- **Word and Knowledge:** Mini crossword; Daily crossword; Word search;
  Anagrams; Jumble; Missing headline word; Quote completion; Category grouping;
  News vocabulary; Political terminology; Geography challenge; Logic grid;
  Number puzzle; Daily riddle; Connections-style word groups.
- **Prediction:** Predict Tomorrow's Headline; Market Up or Down; Sports
  Predictor; Weather Challenge; Election Predictor.
- **Named only in its launch list:** Local Landmark Challenge; Sports or
  Weather Predictor; Restaurant Challenge.
- **Scheduled events** (competitions built from the games above, not new
  games): Friday Night Trivia; Local History Month; High School Challenge;
  Election Knowledge Cup; Restaurant Week Quiz; Holiday Tournament; Community
  Sports Championship; Business Leader Challenge.

### From the Business Plan (`PressPlay-Today-Business-Plan.docx`)

- **Game Catalog, News and media literacy (6.1):** Daily News Quiz; Fact,
  Fiction, or Satire; Spin Detector; Source Check; Who Said It?; Complete the
  Headline; News Timeline; Find the Missing Context; Build the Front Page;
  Editor for a Day; AI or Journalist?; Before You Share.
- **Predictions (6.2):** What Happens Next?; Tomorrow's Headline; Sports
  Predictor; Market Reaction; Weather Challenge; Election Predictor; Awards
  Predictor; Business Outcome Challenge.
- **Local and historical (6.3):** Name That Landmark; Guess the Neighborhood;
  Then and Now; Guess the Year; Archive Detective; What Did It Cost?; Local
  Legend; Map Challenge; Lost Local Businesses; This Day in History.
- **Community and social (6.4):** Would You Rather?; Community Pulse; Debate
  Arena; Neighborhood Battle; City versus City; Reader Bracket; Caption This;
  Rank the Stories; Public Priority Challenge.
- **Word and knowledge (6.5):** Mini Crossword; News Connections; Headline
  Jumble; Quote Completion; Category Match; Daily Riddle; Word Search; News
  Vocabulary; Logic Challenge; Memory Match.
- **PressPlay Local (5.3):** Know Your City; Name That Landmark; Then and Now;
  Local History Challenge; Restaurant Mystery; Neighborhood Battle; City Hall
  Challenge; Local Election Quiz; Weather Predictor; High School Sports
  Challenge; Local Business Bracket; Weekend Events Challenge.
- **PressPlay Sports (5.4):** Winner predictions; Score predictions;
  Player-performance picks; Tournament brackets; Historical trivia; Rivalry
  challenges; Live-game polls; Starting-lineup challenges; Fan-versus-fan
  competitions; Newspaper sports leagues.
- **PressPlay Business (5.5):** Market Up or Down; Earnings Predictor; Name
  That Company; CEO Challenge; Bull or Bear; Economic Indicator Match; Startup
  or Shutdown; Brand History; Market Reaction; Business Headline Decoder.
- **Elsewhere in the plan:** PressPlay Daily (a five-to-ten-minute daily set
  mixing a top-story question, a local question, a business or science
  question, a sports or culture question and a prediction; a bundle of the
  games above rather than a new one); Local Challenge (launch list, 12.2);
  Restaurant Week Game and Technology Quiz (sponsored examples, 10.2).

### From the Strategy and Phase One Plan (`PressPlay-Strategy-and-Phase-One-Plan.docx`)

Daily News Quiz; What Happens Next; Fact, Fiction, or Satire; Spin Detector.
It also names **Today's Five**, the five editor-picked headlines of the day.
That is the news list the games are built from, not a game, so it was not
ranked.

### From the Publisher Pilot One-Pager (`PressPlay-Publisher-Pilot-OnePager.docx`)

It names no individual games. It promises "quizzes, predictions, and
challenges," a "next-day prediction that brings readers back" (What Happens
Next?) and QR-code challenges printed in the paper, linking print readers to
a game online.
