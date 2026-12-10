## 2026-12-09 — Draft a daily Complete the Local Headline game (#34)

PressPlay can now draft a fifth local game. A new command,
`npm run local-headline`, takes the best Denver stories of the last two days,
and for three to five of them Claude hides one key word in the headline and
offers three believable wrong words. Readers will fill in the blank. The game
is saved as a draft that nobody sees until an editor approves it.

Claude only sees the headlines, since the Denver Post hasn't given permission
to use full articles. Every answer is checked against the headline PressPlay
itself stored: if the hidden word isn't really in it, shows up twice (which
would give the answer away), or is a small word like "the", that item is
thrown out, and if fewer than three good items are left, nothing is saved. The headline,
link and source always come from PressPlay's own story records. It makes at
most one game a day (Mountain time), it shares the same $10 a month Claude
budget as the other games, and `npm run local-headline:dry` shows what it would
make without saving anything.

One small fix came with it: the Know Your City quiz used to treat any local
quiz from today as its own, so the headline game would have stopped it. Now
each game only counts its own kind.
