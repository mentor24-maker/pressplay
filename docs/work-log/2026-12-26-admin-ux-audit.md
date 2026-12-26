## 2026-12-26 — Check every PressPlay admin screen against the Alphire UX rulebook

The last step of the admin restyle: a check that every rule in the shared rulebook is either met on the admin screens or has a written reason why not.

What changed, in plain words:

- **A rule-by-rule table** now sits in `docs/ALPHIRE_UX.md`: every rule in sections 0 to 10, whether it is met, and which test or review keeps it true.
- **Ten leftover inline styles are gone.** A few screens still carried their own spacing and red text written into the page; they now use named classes in the admin stylesheet, and a test fails if one comes back.
- **Filter bars can no longer wrap onto a second row.** The search and filter bars on Games, Players and the tables now stay on one line, with the search box keeping room for 16 characters.
- **One line under each title.** Players and Stories had a second line of help; it was folded into the single line under the title, and every title's line is now one sentence of 150 characters or fewer, checked by a test.
- `docs/OVERVIEW.md` describes how the admin screens look and behave now.

After review sent it back, these were fixed:

- **Games' Clear button** now empties both lists (Type and Status), including a pick that was never sent with Filter.
- **Players' actions** (Block and the red Remove icon) stay in one row at 1024 wide; the name columns' minimum width was lowered so the table fits without scrolling.
- **Stories' Hide / Unhide** is the small row button, and the bullets in a satire game's card sit inside the card.
- **The audit table is more honest:** worded row buttons are marked as an exception to 3.10, and the test for one-sentence title lines now also reads the lines written as templates (Stories, Sources, Today's Five).
- **The screens were opened in a real browser** (a headless one, against a local stand-in with made-up data) at 1440 and 1024 wide, and the public home, Know Your City and a built page produce the same markup as before this series.

The public site was not touched. The "Filters" button the rulebook describes for a bar with too little room is not built (today's bars fit without it).

**Second send-back (Remove dialogs and error messages).** A rule added last round to keep a row's buttons on one line also told everything inside the row's form not to wrap, which cut the warning in the Remove Player and Remove Access boxes off at their edge, and let a long error beside a row's buttons stretch the whole table. Now only the buttons keep their words on one line; the dialog and the error wrap, and an error drops to its own line under the buttons. A test fails if either inherits "no wrapping" again. Both were opened in a browser with made-up data at 1440 and 1024 wide.

**Third send-back (error messages squeezed narrow).** The error shown beside a row's buttons was made exactly as wide as those buttons, so it came out a word or two per line and very tall. It now has a readable minimum width (12rem), and when two forms share a row (Users: Change and Remove; a game's Publish and Retire) their buttons stay in one row with the error on its own line under all of them. A test keeps both rules. I opened Users, Stories, Games and Players in a browser with made-up data, with errors held, at 1440 and 1024 wide: the messages read in 3 to 7 lines or one wide line, and Users and Players tables still fit their space (Stories' table already scrolled inside its box before this change).
