## 2026-12-27 — Let anyone play, and invite them to register to see how everyone else answered (#94)

Until now a box covered every game until the visitor registered, and no answer was saved anywhere, so there was nothing to compare with. The game pages now follow Normie: two columns, the game on the left and how everyone answered on the right.

- Anyone can play. The box over the games is gone.
- After each question, a registered player sees a bar for each answer with its share and count, their own answer and the right one marked.
- Everyone else sees an invitation to register in that column, with the form right there. The server does not send them the figures.
- Answers given before registering join the new account, so the results show at once and the player keeps their place.
- Each person counts once per question, and their first answer is the one kept.

Testing with a slow connection found that two quick answers from a new visitor counted as two people. The page now sends answers one at a time.

This adds a private table, `game_answers`, and a function, `save_game_answer`, which have to be created in the live database. Until then the games play but nothing is counted.
