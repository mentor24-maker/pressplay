## 2026-12-27 — Let news staff train the AI: rate the games it drafts, and have the next drafts follow what they liked (#98)

Staff can now teach the AI how their newsroom likes its games. Under a game the
AI drafted, they mark each question Good or Needs Work and can say why. Editing
a question counts too. Every five pieces of feedback become a few one-sentence
lessons, and all seven drafters follow them. The new Train the AI screen shows
the scores and the lessons, which staff can turn off, reword, delete or write
themselves.

The model is StarCaster's Outreach Wizard. Two things are different here: the
lessons join every drafter through one wrapper around the AI client, so no
drafter was rewritten, and a rewritten question is not rated, because the words
are no longer the AI's.

The browser test caught what 683 unit tests did not: the game page never fetched
who made the game, so the rating section would not have shown at all.

The three new tables must exist in the live database before this merges.
