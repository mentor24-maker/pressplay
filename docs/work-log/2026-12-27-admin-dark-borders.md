## 2026-12-27 — PressPlay's admin screens still have light grey borders: make every border dark, as Alphire UX rule 2.7 says (#88)

The shared rulebook now bans light grey borders, because they make it hard to see where one thing ends and the next begins. PressPlay's admin still drew form fields, tables, cards and dialogs in one.

Every border and dividing line on the admin screens is now a dark slate from PressPlay's own palette. Disabled buttons have it too. A plain button's border still turns darker when the pointer is over it, and a field's when you click into it.

The pale value is gone, and a new test fails if a border is ever made pale again. No size or spacing changed. The public site, and the page preview that shows it inside the admin, keep their own look.

Review then found one more pale line: the thin divider on the page preview screen, which the browser drew in its own light grey. It is now dark like the rest, and the test also fails if an admin screen uses a divider without a rule that styles it.
