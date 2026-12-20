## 2026-12-19 — Show what each public game page plays now in admin (#70)

The admin dashboard has a new **Public game pages** block. For each game on the site it shows which game is playing right now (its id, title and when it was published, in Mountain time). If a page has nothing published, the line turns red, says what players see ("No quiz is ready yet"), and links straight to that game's drafts so staff can publish one. The block asks the database the same way the public pages do, so the dashboard and the site can't disagree.
