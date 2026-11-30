## 2026-11-29 — Update the overview to match the fixes merged on 28 November (#22)

`docs/OVERVIEW.md` is the plain-English description of what PressPlay does
today. It still listed several things as broken or missing that were fixed
on 28 and 29 November, so anyone reading it would have thought the private
full-copy store was further from ready than it is.

Now it says what is true: the six fixes the 9 November review asked for
before any outlet's full copy is switched on are all done, and each one is
described where it belongs (the robots.txt name match, keeping the real
article, the 2 MB web-page-only limit, one page cap per outlet, one time
limit for the whole run, and leaving failed links alone for a day). It also
describes the 14-day clean-up of old stories and the offline practice run's
sample dates, and drops the two notes about those problems. The ticket
expected three of the fixes to still be open, but they had merged by the time
it was built, so the overview reflects that.

Only documentation changed; nothing PressPlay runs reads this file.
