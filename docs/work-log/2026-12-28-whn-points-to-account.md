## 2026-12-28 — What Happens Next? points live in one browser: award them to the account when staff record the result

Until now a What Happens Next? player's picks and points lived only in their own
browser, so clearing it, or opening the site on a phone, lost them. Now, when staff
record what really happened at the Games manager, every signed-in player who picked
that option is paid the points the rules say a correct prediction is worth.

If staff made a mistake and change the result, the points follow: players who were
paid for the wrong option have them taken back (as a new line in the points ledger,
never by erasing the old one) and the right ones are paid. Recording the same result
twice changes nobody. The staff message says how many players were paid and how many
had points taken back; if the payment fails, the result is still saved and the
message says so.

A signed-in player now sees their picks and points on any device, and a pick shows
as locked only once it is saved on their account. Visitors keep the old
browser-only version. The page shows the points from the rule instead of a fixed 10.

**After review.** Review found six problems, and all six are fixed. A pick made
before staff edited a question (for instance swapping its options) is no longer
paid or shown; only picks on the question as written now count. A visitor who
registers after the result is recorded is now paid: their saved picks move to the
account as soon as they sign in. A single failed read no longer turns a signed-in
player into a visitor (the last known picks stay, with a Retry button). Picks left
in a shared computer's browser are cleared once they join an account, so they
cannot land on someone else's. "Your points" now uses the whole ledger balance, so
it never drops when a question leaves the page. And after a reload a signed-in
player again sees how others picked. If two staff record different results at the
same moment, the payment settles again so the last result recorded is the one paid.

**After the second review.** Three more problems on the page are fixed. If the very
first look at the account fails, the page no longer lets a signed-in player lock a
pick as if they were a visitor: until the account can be read there is no lock
button, no points total and no "you did not make a pick" line, and Retry brings
them back. A visitor's pick is no longer erased from the browser when it did not
reach the account: only picks the account now holds, and those for closed
questions, are removed; an open one that failed stays (tied to that account) and is
sent again. And if the sign-in ends while a pick is being locked, the pick is kept
in the browser and the page says so, instead of silently vanishing. On the server,
signing in now also pays any decided question the player has a pick on but no
points for, so a payment that failed once is retried, and paying a player reads
the result again and settles once more if staff corrected it in between.

**After the third review.** The shared-computer problems are fixed at the root.
Every pick kept in a browser now remembers which question wording it was made on
and whose it is. Nothing from the browser is shown or sent until the page knows who
is playing, and then only a pick that matches the question as it is written now
and belongs to nobody or to this player. So one player's leftover pick can no
longer become the next player's answer, a reworded or reordered question can no
longer lock the opposite option, and a pick is never shown as locked while the
account cannot be read. Reads of the account are numbered so a slow old reply
cannot undo a newer one (the lock button no longer reappears after a pick is
saved). Staff can no longer reword a question or its options once a result is
recorded, so a later correction always reaches everyone who was paid. Signing in
now pays everything the player is owed, points are dated the day the result was
recorded, and with the rule switched off a correct player just sees "You called
it." The which-picks-may-be-used rules now live in one plain file with tests.

**After the fourth review (Dane chose "the server remembers every pick").** The
cause of the last three rounds was two copies of a pick, one in the browser and
one on the server, that could disagree. The browser now keeps no copy at all,
for visitors too (the old copies are removed when the page opens). A pick shows
as locked only once the server holds it. A visitor's picks are read back from
the server under their own browser cookie. Every pick now says which player it
was made for, and the server refuses it, saving nothing, if the sign-in has
changed since, so one person's pick can never be saved as another's or as a
visitor's. If a visitor's earlier picks cannot join the account at sign-in, the
page says so and pauses picking instead of offering the question again. While
the page is still checking who is playing it no longer says "You did not make a
pick". Also fixed: recording the same result again keeps its first date, a
date-only edit keeps the question's stored wording exactly, and signing in pays
the points before the page reads the total. The old browser-pick file and its
tests are gone; new tests cover each of these.

**After the fifth review.** Three page problems and four smaller ones are fixed.
A visitor who locks a pick and then registers from the "How Everyone Answered"
panel now sees the figures: the panel first moves their picks to the new account
and then asks as the player who signed in (before, it asked as a visitor, was
refused and stayed on "Loading…" for ever). If a sign-in ends while a pick is
being locked, the panel clears instead of sticking. The old "It was not saved"
warning no longer stays beside "Your pick is locked". If a visitor signs in from
another tab and then locks a pick here, the page runs the whole check again, so
their earlier picks move to the account too and are not offered a second time.
Signing in no longer waits more than 8 seconds for the points to be paid (the
payment finishes after the reply), so the page no longer says the picks could
not be moved when they had. A visitor's points are now worked out on the server
from every pick they saved, so they do not drop when a question leaves the page.
When a question has used up its picks for visitors without an account, the page
says registering lets them pick now, instead of "Try again". New tests cover the
panel's choice of what to do with the last pick, the shared check, the visitor
total, the payment wait and the "full" reply.

### Round 6 (after Dane chose one more repair round)
Dane chose to give the pull request one more repair round. This round fixes a pick that the page said was not saved but that the results panel beside it could still send later, and could then win over what the player chose next.

- The results panel now asks again only about a pick the server holds. If a save fails, or a visitor's pick is refused because the question is full, the panel forgets the pick and offers no Retry. If the save did go through but the reply was lost, the game tells the panel once it has seen the pick on the server.
- If the signed-in player changes between the two reads of the check, the check runs again, up to three more times, then says so.
- When a pick is refused because the sign-in changed, the header, the panel and the game all check again, and the note stays on screen.
- If staff record a result or reword a question while a page is open, locking now says the question has closed or changed and asks for a reload, instead of "Try again".
- Each saved pick is returned with the question it was made on. A page cached before staff reordered the options no longer shows the opposite option as locked.
- A visitor no longer sees points for a decided question staff moved back to draft: the same published-or-retired rule the points ledger uses.

Tests added for each of these.
