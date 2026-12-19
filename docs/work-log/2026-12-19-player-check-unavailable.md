## 2026-12-19 — Hide the Register to Play cover and nav name flicker when the player check fails (#65)

When the site could not check whether someone was signed in, the header wrongly showed a signed-in player as signed out ("Register to Play"). Now both the header and the game pages tell the difference between "not signed in" and "couldn't check". On a failed check the header says "Couldn't check sign-in" with a Retry button, and a game stays playable with a small note and its own Retry. The header also no longer flashes "Register to Play" while the check is still running.
