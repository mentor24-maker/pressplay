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
