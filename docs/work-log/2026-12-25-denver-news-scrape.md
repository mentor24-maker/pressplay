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
