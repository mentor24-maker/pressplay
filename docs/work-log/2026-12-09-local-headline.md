## 2026-12-09 — Draft a daily Complete the Local Headline game (#34)

PressPlay can now draft a fifth local game. A new command,
`npm run local-headline`, takes the best Denver stories of the last two days,
and for three to five of them Claude hides one key word in the headline and
offers three believable wrong words. Readers will fill in the blank. The game
is saved as a draft that nobody sees until an editor approves it.

Claude only sees the headlines, since the Denver Post hasn't given permission
to use full articles. Every answer is checked against the headline PressPlay
itself stored. An item is thrown out if the hidden word isn't really in it,
or if the puzzle would give its own answer away: the word shows up a second
time (even inside a longer word, like "fire" in "Firefighters"), it is a small
word like "the", one of the wrong choices is already in the headline, or two
choices are really the same word. Stray punctuation such as a colon is trimmed
off every choice so none stands out. If fewer than three good items are left,
nothing is saved. The headline,
link and source always come from PressPlay's own story records. It makes at
most one game a day (Mountain time), it shares the same $10 a month Claude
budget as the other games, and `npm run local-headline:dry` shows what it would
make without saving anything.

One small fix came with it: the Know Your City quiz used to treat any local
quiz from today as its own, so the headline game would have stopped it. Now
each game only counts its own kind.
