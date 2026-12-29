## 2026-12-28 — Fix: the restore check now fails when its load stops early

Review found two gaps in the daily restore check. First, if the loading program was killed part-way, the check still said "restore ok". Now anything other than a clean finish counts as a failed load. Second, the check's 300-second limit was longer than the 180 seconds the scheduler allows all checks together, so a stuck restore would be cut off before it could raise its alarm. The limit is now 90 seconds, and the check stops its own load after 70.
