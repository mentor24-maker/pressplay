## 2026-12-18 — Add game card and latest headlines blocks and a preview to the page builder (#56)

The page builder staff use at /admin/pages can now put two live things on a page. A **game card** shows one published game (its kind, its title and, for Know Your City, a Play button). **Latest headlines** lists the newest stories, from 1 to 10, for all topics or one. Saving refuses a game card for a game that is not published, and a game retired later quietly drops out of the page instead of showing a broken card.

Each page's editor also has a **Preview** link. It shows the saved page exactly as visitors would see it, even while it is still a draft, but only to signed-in staff. Tests cover each new block's checks and the quiet drop of an unpublished game.
