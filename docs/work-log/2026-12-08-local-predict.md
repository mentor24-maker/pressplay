## 2026-12-08 — Draft City Hall Challenge predictions from developing local stories (#31)

PressPlay can now turn today's Local news into draft prediction games. A new
step reads each Local story from today and asks Claude one question: is this
about a decision that hasn't happened yet, like a council vote, a budget or a
ballot measure? If it is, Claude writes a "what happens next?" question with
two to four answers and the date we'll know the result. Each draft is checked
before it's kept (a real question, answers that differ, a date still to come)
and saved as a draft for an editor to approve. Readers see nothing yet.

Stories with no upcoming decision are skipped, not forced into a question.
A story is never paid for twice: once it has a draft, or once Claude has said
it has no decision, it isn't sent again. Every call counts against the same
$10-a-month limit as the fact sheets. `npm run local-predict:dry` shows the
questions without saving them, and `npm run local-predict` saves them.
