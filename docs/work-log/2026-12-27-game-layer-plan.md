## 2026-12-27 — The game layer plan is only on Dane's MacBook: add it to the repository (#96)

PressPlay now saves what players answer, so Dane asked for the full plan of the game built on top of it, with Normie as the model. `docs/GAME_LAYER_PLAN.md` holds it: 18 tickets in four phases.

- Phase 1 makes points that can be trusted. It is filed as PP-105 to PP-109.
- Phase 2 is what players see: a dashboard, points history, leaderboard, settings and badges.
- Phase 3 is the Game Manager, where admins set scoring, levels and badges.
- Phase 4 brings people back, with a result card to share and short messages.

Planning it found that three of the game pages carry the right answers in their source, so fixing that comes first. Later phases are filed when the one before is live.
