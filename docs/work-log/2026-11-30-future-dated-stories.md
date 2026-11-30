## 2026-11-30 — Drop or clamp feed stories dated in the future (#25)

Some news feeds stamp a story with a date that has not happened yet. PressPlay
scores a story by how fresh it is, and a story "from the future" looked as
fresh as possible, so it sat at the top of the homepage until the clock caught
up with it.

Now a story may be at most one hour ahead (two computers' clocks often differ
a little). Anything further ahead is left out when new stories are collected;
the feed still carries it, so it is picked up once its date is close. A story
already saved with a future date gets a score of zero and no longer lifts the
stories grouped with it, until its date arrives and it is scored normally.
New tests check a story one day ahead (left out, or scored zero) and one five
minutes ahead (kept, scored as brand new).
