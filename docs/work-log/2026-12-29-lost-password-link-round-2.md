## 2026-12-29 — Add Lost Password link on login page (review fixes)

Review of the Lost Password page found two real problems and three smaller ones, all fixed here.

- **The page no longer gives away who has an account.** Asking for a reset twice in a row used to say "could not be sent" for a real account (Supabase makes you wait 60 seconds between emails to one account) but not for an unknown address. Now only errors an unknown address would cause too (Supabase unreachable, too many requests from one visitor) say "could not be sent". Everything else gets the normal "a link is on its way" reply and is written to the server log.
- **A used link stops working for good.** The "try again" cookie was being deleted with the wrong path, so the browser kept it and the same link could set a third password. It is now deleted with the path it was set with, on the reset page and on the staff-invite page, which had the same slip.
- **Players with a missing profile get one back** when they reset their password, as they already do when signing in.
- **A passing Supabase hiccup no longer kills a good link.** The form stays on screen with "press Save New Password again".
- **Docs** now say that asking for a reset makes an unopened staff invite email stop working, so an admin must invite again.
