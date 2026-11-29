## 2026-11-29 — Stop retrying failed or teaser article links on every run (#20)

When PressPlay opens an outlet's article page to keep a private copy (only
for outlets that have said yes; none have yet), some links do not work: the
site answers with an error, its robots.txt says our reader may not open it,
or the page holds only a short teaser. Until now, every 20-minute run asked
for those same broken links again, which is rude to the outlet's site and
wastes the run's limited time.

Now each such link is written down in a new private table, `failed_links`:
just the link, the outlet, a short reason (like "HTTP 500") and the time,
never any of the page's words. For the next 24 hours ingestion leaves that
link alone, without even reading robots.txt, and it does not count against
the outlet's 25-page limit, so the stories behind it still get their turn.
After 24 hours the link is tried once more, and old notes are deleted.

The run's report now says how many links it skipped and how many it newly
wrote down, and if the table cannot be read or written it says FAILED
rather than printing a zero. This was the last item on the overview's "Not
safe to switch on yet" list.

After the change that makes feeds from the same outlet share one page limit
landed first, this one was brought up to date with it: a skipped link still
costs nothing, so it never eats into the limit an outlet's other feeds share.
