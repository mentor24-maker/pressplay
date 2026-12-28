## 2026-12-28 — Answers given before points existed earn nothing: add a daily catch-up that pays what was missed (review fixes)

Review found that the daily points catch-up could get stuck. If one player's points
could never be worked out, the run stopped there and the next run started on the same
player, so everyone after them was never paid. That is fixed: a player who cannot be
paid is noted and skipped, the rest are still paid, and the run is shown as failed with
the reason. If five players in a row fail (the database is probably down) the run stops,
and the next one carries on after them.

Two more gaps are closed. A run that ran out of time and also had errors used to show as
"more to do next run" with no sign of the errors; it now shows as failed, with the error,
and still remembers where to carry on. And when the catch-up cannot read its own last run,
that is now written on the admin dashboard as a failure, without losing the place an
earlier run had saved.
