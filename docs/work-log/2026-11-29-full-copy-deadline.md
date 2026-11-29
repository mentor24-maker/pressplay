## 2026-11-29 — Add one time limit for the whole full-copy fetch in ingestion (#18)

Every 20 minutes a scheduled run collects the news, and Vercel stops that run
at 60 seconds. For outlets that let us keep a private copy of their articles,
the run also downloads article pages, and that step had no clock: a slow
outlet could push the run past 60 seconds and lose pages it had downloaded but
not yet saved.

Now the page step has one deadline, 40 seconds from the start, shared by every
outlet. It never starts a new page download with less than 10 seconds left;
those pages wait for the next run, and the run's summary says how many.
Downloaded text is saved five pages at a time as it arrives, instead of all at
once when an outlet finishes, so a run that is cut short keeps what it got.

No outlet has private copy switched on yet, so the live site sees no change.
This was the first item on the "not safe to switch on yet" list.
