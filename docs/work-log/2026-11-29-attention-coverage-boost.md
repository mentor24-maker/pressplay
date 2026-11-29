## 2026-11-29 — Raise attention scores for events covered by several outlets (#21)

The homepage shows the 20 stories with the highest "attention" score. Until
now that score only measured how new a story was, so a story five outlets
were all covering ranked no higher than one only a single outlet ran.

Now freshness is still the base, but it tops out at 80 points, and a story
gets 5 more points for each extra outlet covering the same event (up to 20
more). Three stories from the same outlet don't count as wider coverage. The
score still runs from 0 to 100.

Because we only know which stories belong to the same event after the
grouping step runs, a new step runs right after it. That step recounts the
outlets and saves only the scores that actually changed. If grouping fails,
the new step is skipped and the run says so, instead of quietly reporting
nothing changed. The command-line run prints one line about it, and the
scheduled run includes it in its report.

All the numbers on the homepage drop a little (up to a fifth). Stories with
one outlet keep the same order among themselves, and widely covered stories
move up.
