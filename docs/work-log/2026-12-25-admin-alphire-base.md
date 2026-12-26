## 2026-12-25 — Give PressPlay's admin screens the Alphire UX base values without changing the public site

The admin screens now share the sizes, spacing and title layout of the other
Alphire apps, in PressPlay's own colours. Every admin page has one title with the main button at its right,
Title Case on headings and buttons, and a trail (Games › New Game) where pages
nest. The side menu uses PressPlay's navy and blue and marks the page you are on; it
still shows only the links your role may open.

The public site is untouched. The new admin stylesheet applies only inside the
admin frame, so moving from the admin to a public page changes nothing, and the
page preview keeps the public look so it shows what players will see.

A new test in `npm run verify` fails, naming the value, if a shared size or
spacing value drifts from the recorded Alphire values, if text is hard to read on
its background (under 4.5 to 1), if a style rule could reach the
public pages, or if a colour is typed straight into an admin file. The new
`docs/ALPHIRE_UX.md` explains how it works and how to take newer values.

### Review fixes (same day)
The first review found four things, and all four are fixed. The three game players on a game's "Preview as a Player" section now keep the public look. Side menu links are the shared grey again (a general link rule had been winning over them). Headings, buttons, labels and column names across the admin screens are in the capital letters the rulebook asks for. The Sources page says its one line once instead of twice. This time every admin screen was also opened in a real browser, signed in as an admin and as an editor, against a small local stand-in that answers with made-up data; nothing real was touched.

Review round 3: a last sweep of capital letters on the admin screens. "Add Block", "Approve and Publish", "One-Line Note (Optional)", the game form's "(Fiction)", "(Satire)", "(The Place Is Hidden)" and "(Mark the Right One)", and the players search box's label now follow the same capital-letter rule as the rest. Words only; no styles changed.

### Dane's change: shared rules, PressPlay's colours (same day)
Dane asked that each app keep its own colours ("shared rules but let each app keep its own colors"). The admin stylesheet now has two groups under the same names: the **shared** values (sizes, spacing), still the same as Alphire's and still checked against a recorded copy, and the **look** values (every colour, the font, the corners), PressPlay's own: its navy headings and table heads, its blue main action, its Inter font and its rounder corners. Where a brand colour was too pale for readable text, the admin uses a darker shade (a deeper blue for links, a darker green for Save); `docs/ALPHIRE_UX.md` lists each. The test now fails when text is under 4.5 to 1 on its background, and no longer minds which readable colour is used. One last capital letter fixed in the page editor's text label.
