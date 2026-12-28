## 2026-12-27 — Players earn nothing for a quiz: award points for right answers, finished rounds and perfect rounds

Until now PressPlay kept a points ledger but nothing put points in it. Now when a
signed-in player answers a question in the Daily News Quiz, Know Your City or
Fact, Fiction, or Satire, the site works out everything they are owed and adds it:
10 for each right answer, 5 for finishing the round, 20 more for a perfect round,
and 25 on every seventh day in a row. A perfect five-question round is 75 points.

The sums live in one function, so the daily catch-up coming later pays by exactly
the same rules. Playing again earns nothing, old rounds stop paying a day after a
newer one replaces them, and answers a visitor gave before registering are paid
when they sign up. If awarding fails for any reason the player still gets their
normal reply and the answer is kept; the reason is logged. Players do not see
points yet: that is the dashboard ticket.

**Review fixes (28 December).** Review found three faults, now fixed. The
seventh-day bonus could be paid twice for one run of days (when the run grew, or
when a game was retired), so the streak now also counts the days the ledger already
records and never pays a bonus it has already paid. Points are now worked out after
the reply is sent, so a stalled points read can no longer hold up the reply. And a
visitor with a long play history who registered had only part of it paid; their
earlier games are now read a page at a time, so every game is paid.
