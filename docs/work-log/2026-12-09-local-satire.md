## 2026-12-09 — Draft a daily local Fact, Fiction, or Satire round (#33)

PressPlay can now draft a daily "Fact, Fiction, or Satire" guessing round from
Denver local news. Each day it takes the top Local stories, and Claude picks
three of them as the real headlines. Claude then writes one made-up headline
that sounds real and one that is clearly a joke. The round is saved as a draft
that no reader sees until an editor approves it (that approval screen comes in
a later ticket).

The real headlines are protected: Claude can only point at a story by its id,
so the headline words and the link always come from our own database. Both
invented headlines carry a "needs an editor's check" flag. The step drafts at
most one round per Mountain-time day, and it shares the $10-a-month AI
spending limit with the other games. When the limit is reached it stops before
calling Claude and says so. Run it with `npm run local-satire`, or with
`npm run local-satire:dry` to try it without saving anything.
