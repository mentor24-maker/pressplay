## 2026-12-25 — Locate some local newspapers in the Denver area and scrape stories

PressPlay needed real stories to work with, and its Local category had only
one feed. Dane chose option B on the ticket: add more Denver outlets, and keep
the full text of a few of them privately, without asking them first.

Six Denver news feeds are added to the Local category, each checked to be live
and readable: Denverite, Colorado Sun, Colorado Public Radio, 9NEWS Denver,
KDVR FOX31 Denver and Westword. Stories show headline, short snippet, credit
and a link back, as before.

Full text is switched on for three of them, enough to try the neutral fact
sheets: Colorado Public Radio (its feed carries the whole article) and Colorado
Sun and KDVR (the article page is read, only where the site's robots.txt allows
it). The text goes only in the private table, is never shown to players and is
deleted after 30 days. The other three stay headline-only: Denverite says in its
robots.txt it does not want its text used for AI training, and no clear terms
were found for 9NEWS and Westword. The Denver Post's own switch stays off.

The written rule in the code, README and overview now says "outlets Dane has
switched on", not "outlets that said yes". A test now pins the exact three, so
turning on another outlet is a deliberate change.

### Rework: stored articles are not sent to OpenAI

A reviewer found that fact sheets and local predictions send stored article
text to OpenAI, and that the Colorado Sun, KDVR and Colorado Public Radio all
tell OpenAI's crawler (GPTBot) to stay out in their robots.txt. Dane chose
option A on 25 December 2026: keep the full articles as private samples, but
never send them to OpenAI. OpenAI still sees only headlines and snippets.

In the code, stored text now goes to OpenAI only for an outlet whose entry in
`data/feeds.json` says `"sendToAI": true` inside `fullCopy`. None does. So fact
sheets, which need full text from two outlets, stay idle for now, and local
predictions use snippets. The overview now says this plainly, and its old
"once that outlet agrees" wording and "12 feeds" counts are corrected (there
are 18 feeds, 3 with full copy on).

### Rework: clean Westword blurbs, and stop reading every stored article

Two fixes from the second review. Westword's feed ends each blurb with a
filler line ("The post ... appeared first on Denver Westword."), which showed
on the home page; that line is now cut off before the blurb is shortened.
Also, the fact-sheet job used to download every stored article and then throw
away the ones it was not allowed to send. It now stops at once when no outlet
is allowed, and otherwise asks the database only for the allowed outlets, so
it no longer pulls gigabytes of text a month for nothing.
