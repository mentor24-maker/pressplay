## 2026-12-28 — Keep a backup off the Mini and prove a restore works (second review fixes)

The daily restore check starts a temporary copy of the database to try the
backup. Review found two ways it could leave that copy, and the data in it,
behind on the Mini. If the backup file could not be read while loading, the
check crashed instead of cleaning up; now it reports one plain failure line and
cleans up. And if the relay cut the check off for running too long, nothing
could clean up after it; now each run first stops and removes any leftover
temporary folder whose run is gone, leaving a run still in progress alone.
