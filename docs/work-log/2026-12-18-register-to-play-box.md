## 2026-12-18 — Cover every game with a Register to Play box until the player signs up (#61)

Each of the four games (Daily News Quiz, Know Your City, Fact, Fiction, or Satire, What Happens Next?) now sits behind a "Register to Play" box for visitors who are not signed in. The game shows dimmed underneath and cannot be clicked. The visitor fills in the same registration form as the Register page, the box then says they are registered, and a "Press Play" button removes it. Players who are already signed in never see the box. The sign-in check happens in the browser, so the game pages stay cached and fast.

The box's "Sign in" link now brings people back to the game they were on (only to a page on this site, never elsewhere).

**Rework (review round 1):** If the "who is signed in" check fails (a network blip or a slow sign-in service), the game now stays playable instead of locking everyone out. Only a real "nobody is signed in" answer shows the box. The box now sits in the same grid cell as the game instead of floating over it, so a tall form on a short game pushes the page longer instead of covering the footer. The game is no longer dimmed while the check is running.

Round 3: the "who is signed in" check on the server now tells "nobody is signed in" apart from "the sign-in service could not answer". Only the first locks a game behind the Register to Play box; if the service is down or slow, the server answers with an error and the game stays playable, so a signed-in player is never shut out by an outage.
