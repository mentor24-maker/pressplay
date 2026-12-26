## 2026-12-26 — Check every PressPlay admin screen against the Alphire UX rulebook

The last step of the admin restyle: a check that every rule in the shared rulebook is either met on the admin screens or has a written reason why not.

What changed, in plain words:

- **A rule-by-rule table** now sits in `docs/ALPHIRE_UX.md`: every rule in sections 0 to 10, whether it is met, and which test or review keeps it true.
- **Ten leftover inline styles are gone.** A few screens still carried their own spacing and red text written into the page; they now use named classes in the admin stylesheet, and a test fails if one comes back.
- **Filter bars can no longer wrap onto a second row.** The search and filter bars on Games, Players and the tables now stay on one line, with the search box keeping room for 16 characters.
- **One line under each title.** Players and Stories had a second line of help; it was folded into the single line under the title, and every title's line is now one sentence of 150 characters or fewer, checked by a test.
- `docs/OVERVIEW.md` describes how the admin screens look and behave now.

The public site was not touched. Two things are left for a human look: the screens have not yet been opened in a browser at 1440 and 1024 pixels wide with made-up data, and the "Filters" button the rulebook describes for a bar with too little room is not built (today's bars fit without it).
