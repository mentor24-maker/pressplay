## 2026-12-29 — Points arrive silently: show them as the player earns them

Until now a player earned points without seeing a thing: they landed in the ledger and showed up on the dashboard later. Now the games show them as they happen.

- A right answer in Know Your City, the Daily News Quiz and Fact, Fiction, or Satire shows "+10 points" beside it. The number is read from the points ledger, never worked out in the browser, so it always matches the dashboard. The points are still added just after the answer is shown (so a slow award can never hold up the game); the page looks a few times and, if they have not arrived, says they will show on the dashboard shortly.
- At the end of a round the player sees the points split into right answers, finishing, and a perfect round.
- A visitor sees what the round would have earned, worked out from the live rules, with an invitation to register and keep it.
- When a round takes a player to a new level, the end screen says so once. Reloading the page does not say it again. The animation only plays for people whose device has not asked for less movement.
- On What Happens Next?, locking a pick now says what it pays if it is right.
- Playing a round again says plainly that the first answer counts, and shows no points. The server now tells the page whether an answer was the first one saved, so this holds after a reload too.
- Registering to keep a round's points now really keeps them: the register form moves the visitor's answers to the new account, and the end screen then shows the points as earned. A look at the points that fails is tried again and never wipes what was already shown, and a level reached some other way is not credited to the next round.
- Second round of fixes after review: reloading partway through a round no longer drops points from the end screen (it shows the whole round from the ledger); a Retry after a lost reply is not mistaken for playing again; a visitor who signs in to an existing account and replays is shown the points they are paid; a level is announced only when that round's points took the player over it, wherever the page was reloaded; an answer that was not saved says so instead of "played before"; and registering is told to the page at once and tried again if the move fails.

Nothing changes in what anything is worth or when it is paid, and there is no database change.
