## 2026-12-19 — Keep hidden stories out of event grouping and the admin dashboard's newest list (#64)

Staff can already hide a story from the public site, but two places still counted it anyway: the code that groups stories into events, and the "Newest stories" panel on the admin dashboard. Both now skip hidden stories, so a hidden story can't start or join an event and no longer shows up on the dashboard. Stories that were grouped before being hidden stay in their event for now. A new test checks that a hidden story is left out of grouping.
