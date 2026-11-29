## 2026-11-28 — Delete stories older than a set number of days during ingestion (#17)

The list of news stories used to grow forever. After two days a story stops
being updated, but it stayed in the table with a frozen score. Now every
ingestion run (the job that pulls in news every 20 minutes) deletes stories
more than 14 days old, and its summary says how many it removed.

One thing needed care: games and predictions are tied to a story, and
deleting the story would have deleted them too, along with every player's
answers and points. So the clean-up first looks up which stories have a game
or a prediction and never deletes those. If it cannot look that up, it
deletes nothing that run and says so, rather than guessing.

If the delete itself fails, the summary says FAILED instead of "0 removed",
so a broken clean-up never looks like a quiet day.
