## 2026-11-28 — Make the offline sample feed use dates relative to now (#13)

PressPlay has a practice run, `npm run ingest:local`, that reads a saved
sample news feed from disk instead of the internet, so you can check that
reading and ranking stories works without going online. The saved stories
were dated July 2026. PressPlay throws away anything older than 48 hours, so
by now the practice run was throwing every story away and showing nothing.

Now, each time the practice run loads the sample, it slides every story's
date forward by the same amount so the newest one is three hours old. Because
they all move together, the spacing between them stays the same: the one
story that is meant to be too old is still too old and still gets dropped,
which is part of what the practice run checks. The run shows two stories
again, on any day. A new test checks the date sliding. The real news run is
not affected.
