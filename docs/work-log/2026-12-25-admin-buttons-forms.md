## 2026-12-25 — Draw PressPlay's admin buttons and forms in the Alphire kinds

Every button in the admin now takes one of four kinds, in PressPlay's own colours.
Green is for Save and go-ahead (Save, Publish, Approve and Publish, Record the Result,
Send Invite). Red is for what removes (Retire, Remove Access, Remove). Blue is the one main
action on a screen, in the title row (New Game, New Page) and Sign In on the sign-in page.
Everything else is white: Unpublish, Hide, Unhide, Block, Cancel and the Draft Now buttons.
Small buttons are used inside table rows.

Every box now shows a label that stays on screen: above a text box and beside a short
setting such as a role. The page editor's blocks used to name their boxes only for screen readers;
the names now show. Boxes are sized to what goes in them (a number, a short name, a sentence)
instead of stretching across the screen. The radio that marks a question's right answer now has
"Right Answer" written on its right.

Nothing a form sends changed, and the sign-in and role checks are untouched. Tests in
`npm run verify` now fail for a button with no kind, a box with no label, a box that sets its own
width, and a form that sends a different set of fields than before.
The public site is untouched.

Review found two things. The four right-answer buttons on the game forms all read out the same to a screen reader; each now says which option it marks ("Right Answer: Option 2"), and a test keeps the number from being lost. The section headings on the admin screens used the system font; they now use the same Inter font as the rest of the admin. Also put back a small gap above the "What Happened" form on a published game. The public site is untouched.
