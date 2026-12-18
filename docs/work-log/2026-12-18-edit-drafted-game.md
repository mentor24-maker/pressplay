## 2026-12-18 — Let staff edit a drafted game before publishing it (#52)

Until now a game the AI drafted could only be published as it came, or not at all. Now each game in the Games list has a title that opens its own page, where staff can fix the wording of a question, its options, which option is right, and its explanation (or the matching fields for a headline quiz, a What Happens Next? question, a poll and a satire round) and then press Publish on the same page.

Edits are allowed only while a game is a draft or approved, because readers may already have played a published one and changing its answer would change their score. A published or retired game shows "Unpublish it first to edit it." Saving checks the person is signed in and has a staff role, then checks the contents (no empty question, at least two different options, a right answer that points at one of them) and says what is wrong in plain words if not, writing nothing. Everything the drafter keeps for itself is left exactly as it was.

**Review fixes.** A drafted Know Your Neighborhood quiz (which has a clue and a place instead of a question) can now be edited: staff change the clue and the options, and the place always follows whichever option is marked right. When a save is refused, everything staff had typed stays in the boxes instead of snapping back to the old draft. And a good save is no longer reported as "not saved" just because the database stored the fields in a different order.

### Second rework round
- A neighborhood quiz question no longer shows an Explanation box, because that quiz never has one and what you typed there was silently dropped.
- A headline item now has to stay true to its real headline: exactly one blank, the right answer in the blank must give the real headline back, and a wrong option that already shows in the blanked headline is refused.
- After a refused save the form ticks only the right-answer mark that was sent, not the stored one.
