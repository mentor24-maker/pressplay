## 2026-12-25 — Give PressPlay's admin screens the Alphire UX base values without changing the public site

The admin screens now share the colours, type and title layout of the other
Alphire apps. Every admin page has one title with the main button at its right,
Title Case on headings and buttons, and a trail (Games › New Game) where pages
nest. The side menu uses the shared colours and marks the page you are on; it
still shows only the links your role may open.

The public site is untouched. The new admin stylesheet applies only inside the
admin frame, so moving from the admin to a public page changes nothing, and the
page preview keeps the public look so it shows what players will see.

A new test in `npm run verify` fails, naming the value, if an admin colour or
size drifts from the recorded Alphire values, if a style rule could reach the
public pages, or if a colour is typed straight into an admin file. The new
`docs/ALPHIRE_UX.md` explains how it works and how to take newer values.

### Review fixes (same day)
The first review found four things, and all four are fixed. The three game players on a game's "Preview as a Player" section now keep the public look. Side menu links are the shared grey again (a general link rule had been winning over them). Headings, buttons, labels and column names across the admin screens are in the capital letters the rulebook asks for. The Sources page says its one line once instead of twice. This time every admin screen was also opened in a real browser, signed in as an admin and as an editor, against a small local stand-in that answers with made-up data; nothing real was touched.

Review round 3: a last sweep of capital letters on the admin screens. "Add Block", "Approve and Publish", "One-Line Note (Optional)", the game form's "(Fiction)", "(Satire)", "(The Place Is Hidden)" and "(Mark the Right One)", and the players search box's label now follow the same capital-letter rule as the rest. Words only; no styles changed.
