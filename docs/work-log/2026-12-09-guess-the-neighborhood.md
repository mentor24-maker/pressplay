## 2026-12-09 — Draft a daily Guess the Neighborhood quiz from local headlines (#35)

PressPlay can now draft a daily "Guess the Neighborhood" quiz from Denver
local news. Each day it takes the top Local stories, and Claude keeps only the
ones whose headline or short summary names a specific Denver-area place, such
as Five Points, Aurora or Lakewood. For each one it hides the place name and
offers three or four places to pick from. The quiz is saved as a draft that no
reader sees until an editor approves it (that screen is a later ticket).

Nothing Claude writes is taken on trust. A question is thrown out if the right
place does not really appear in that story's stored text, if the hidden place
still shows in the clue, or if its choices are muddled. The link and outlet
always come from our own database. If fewer than three good questions are
left, nothing is saved and the step says how many were dropped and why. It
drafts at most one quiz per Mountain-time day, shares the $10-a-month AI
spending limit with the other games, and does not stop the "Know Your City"
quiz from being drafted the same day (or the other way round). Run it with
`npm run local-neighborhood`, or `npm run local-neighborhood:dry` to try it
without saving anything.
