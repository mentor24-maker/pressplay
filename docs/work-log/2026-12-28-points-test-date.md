## 2026-12-28 — Fix the points test that starts failing on January 26

One points test saved a pretend "last run" record with a fixed date, 27 December 2026. The points code deletes run records more than 30 days old, so from 26 January 2027 the pretend record would be deleted before the test looked for it. The test would then fail on every pull request, and nothing could merge.

The test now dates its pretend record one hour before the current time, with a short comment saying why. The points code is unchanged, because it was right. The test still checks the same two things: an unreadable run is recorded as failed, and the earlier marker still stands.
