## 2026-11-28 — Refuse the ingest cron address when CRON_SECRET is not set (#12)

The site fetches news every 20 minutes when Vercel's timer calls a private
web address. That address is meant to be password-protected with a setting
called `CRON_SECRET`, but if the setting was ever missing, the check was
skipped and anyone who knew the address could start a fetch.

Now a missing or empty `CRON_SECRET` makes the address refuse outright, with
a message naming the setting, so the mistake shows up straight away instead of
quietly leaving the door open. A wrong password is still turned away as before,
and the right one works as before. The check is a small function with its own
tests, the same rule the fact-sheet address already followed.
