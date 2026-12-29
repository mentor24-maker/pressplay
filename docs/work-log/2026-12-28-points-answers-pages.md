## 2026-12-28 — Players cannot see where their points came from: add Points and My Answers pages

A player could see their points total but not where it came from. Three new pages fix that. "My points" splits the total
by kind of award and by game, then lists every award day by day, with any correction shown as a minus and its reason.
"My answers" lists what the player answered beside the right answer and a link to the story, a page of 20 at a time.
"How Points Work" is open to everyone and says what each award is worth right now, the level ladder, that only the
first answer counts and that points have no cash value and win no prizes. The numbers on it come from the database, so
when staff change a rule the page changes with no code change, and if the rules cannot be read it says so instead of
guessing. The dashboard and the site footer now link to these pages. A right answer is shown only for a question the
player has already answered, so nothing is given away early.

Second review round: How Points Work now says that a What Happens Next? pick pays when its result comes in (only quiz-type rounds have a "current round"), and says exactly what makes a streak day count. The count beside each kind of award no longer counts a take-back as an extra award. The answers page can no longer crash when counting the answers fails: every read now reports a message, never an empty one, and a missing count is an error. A page past the end no longer says "Page 9 of 2"; it points to the last page.

Third review round: if the database answers a request with an error but no words (or with nothing at all, as an empty 404 does), the pages used to read that as "no error" or "no rows". How Points Work could then say no points are being given out, My answers could tell a player with 25 answers they had none, and My points could say "no points yet". Now an empty error always gets a plain message, a reply that is not a list is a failed read with a Retry, and a missing answer count is an error. Five new checks cover it.
