## 2026-12-29 — Give each newsroom its own private AI feedback and lessons

Until now every newsroom would have shared one set of ratings and AI lessons.
PressPlay keeps those apart now. A person's newsroom is worked out on the server
from their staff record (someone who is an admin only through the admin email
setting counts as the first newsroom), never from the page or a form. If it
cannot be worked out, the page says so and shows nobody's feedback.

What stays inside one newsroom: ratings and edits, the scores, the "Waiting for
Your Rating" list, every lesson action (add, the duplicate check, reword,
switch, delete, update) and the "every five pieces of feedback" count. Two
newsrooms can each have a lesson with the same words. Changing another
newsroom's lesson by its number gets the same answer as a deleted one. An update
for one newsroom reads only its feedback, replaces only its suggestions and
leaves the other's count and "last updated" line alone. Because the spending
log has no newsroom column, the first newsroom's updates keep their old label
(so its history still reads) and any other newsroom's has its number in front.

A game of another newsroom shows no ratings and no lessons used, a rating of it
is refused in plain words, and an edit to it is not kept as feedback. A draft
follows the lessons of its game's newsroom; until each newsroom has its own daily
games (PP-127) that is the first one, for the timer, Draft Now and the seven
scripts. The one $10 monthly AI cap is unchanged.

Every function that reads or saves feedback or lessons now needs the newsroom
named. Leaving it out is an error, not a quiet newsroom 1. Tests with two
newsrooms prove nothing leaks either way, and one test checks that every saved
rating, edit and lesson names its newsroom.

Nothing changes on the live site today: there is one newsroom, and everything
saved before still shows for it with the same scores. No database change.
Still open: an invited person lands in the first newsroom, so staff invitations
need to name a newsroom before a second one gets staff accounts.
