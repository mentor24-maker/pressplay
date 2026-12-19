## 2026-12-18 — Add a Players page to the admin for managing registered players (PP-62)

Admins now have a **Players** page in the admin menu. It lists everyone who registered to play: name, email, the date they joined and their last sign-in, newest first, with a search box for name or email. Each player has **Block** (they can no longer sign in; **Unblock** undoes it) and **Remove** (deletes the account for good, after an "are you sure" step).

Why it matters: until now there was no way to deal with a bad or mistaken registration. Staff accounts are never listed and cannot be changed from this page, and editors are told "Admins only." Every action checks again on the server that the caller is an admin and that the target is a player, then reads the result back and says plainly if it did not stick.
