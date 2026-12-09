## 2026-12-08 — Draft a daily Community Pulse poll on a top local story (#32)

PressPlay can now write its first poll. A new command, `npm run local-poll`,
picks the most-read-worthy Denver Post story of the last two days and asks
Claude for one opinion question about it, with three or four answers to pick
from. The poll is saved as a draft that nobody sees until an editor approves
it.

Polls are only worth anything if they're fair, so Claude is told plainly to
keep the wording neutral, never take a side, give balanced answers that cover
the main views, avoid loaded words, and ask only for opinions, never a
question with a right answer. Before anything is saved, the answer is checked:
a blank question, too few or too many choices, or a repeated choice is thrown
out. The poll's headline and link come from PressPlay's own story records, not
from Claude, so the link always opens the real story. Each story gets at most
one poll, so running it twice does no harm, and it draws on the same $10 a
month Claude budget as the fact sheets and the quiz, checked before every call.
