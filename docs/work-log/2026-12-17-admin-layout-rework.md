## 2026-12-17 — Give the admin area its own layout, menu and dashboard (#40)

Review caught a mismatch on the new admin dashboard: its "drafts waiting" number counted every kind of game draft (satire, polls, predictions and so on), but the Games page it links to only lists Know Your City drafts. So the dashboard could say 7 while the page showed 2, and approving everything shown would never bring it to zero.

The dashboard now counts Know Your City drafts the same way the Games page lists them, and the heading says so ("Know Your City drafts waiting"). The number and the page it links to now always agree.
