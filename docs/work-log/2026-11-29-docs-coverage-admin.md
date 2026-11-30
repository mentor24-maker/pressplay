## 2026-11-29 — Update the overview and README for coverage scoring and the admin page (#24)

The two plain-English guides to PressPlay had fallen behind two changes that
merged earlier the same day. The overview still said a story's attention
score was only about how new it is, that the site had no page besides the
homepage, and that the editorial queue had not been started.

Both guides now say what the code does: a story's score is its freshness (at
most 80 points) plus 5 points for each extra outlet covering the same event
(at most 20). They describe the new private `/admin` page, which lists the top
50 stories of the last two days behind one password (`ADMIN_SECRET`), and the
gate in front of it. The settings table lists six settings, and the
"not built yet" list says the story list exists while choosing "Today's Five"
does not. Nothing that runs was changed.
