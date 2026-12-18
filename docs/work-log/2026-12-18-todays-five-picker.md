## 2026-12-18 — Add a Today's Five picker to the admin area (#57)

Editors can now choose the day's five stories from inside the admin. A new
"Today's Five" page (right after Dashboard in the menu) shows five slots, each
a list of the top stories from the last 48 hours. Pressing Save checks the five
picks against the rules built earlier (exactly five, no story twice, none older
than 48 hours), writes them, and reads them back to be sure they stuck. If the
picks break a rule, the page lists each problem in plain words and nothing is
saved; if a write fails halfway, the earlier picks are put back. This matters
because until now nothing could fill the Today's Five table, so the day's
headlines could not be curated by a person. The public home page does not show
them yet; that is a separate ticket.
