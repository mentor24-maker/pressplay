## 2026-12-18 — Add staff roles and check them on every admin page and action (#42)

Until now, anyone who could sign in to the admin could do everything in it. Now
each person has a role. An **admin** can do everything. An **editor** can look
at the dashboard, Stories, Games (and approve a game) and Pages, but cannot
open Users. Someone who signs in but has no role sees "Your account has no
staff role." and can do nothing.

Roles live in a new private `staff` table that only the server can read. The
very first admin comes from a setting, `STAFF_ADMIN_EMAILS`, so someone can get
in before any row exists; if that setting is empty, nobody gets in that way.

Every admin page checks the role itself, the Approve button checks it again on
the server, and the menu hides Users from editors. Approving a game now records
who approved it. Adding people to `staff` is still done by hand in the Supabase
dashboard until the Users page arrives (PP-47).
