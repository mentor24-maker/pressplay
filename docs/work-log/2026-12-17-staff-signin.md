## 2026-12-17 — Replace the shared admin password with staff sign-in through Supabase (#41)

The admin used to be shut behind one shared password that everyone typed into
the browser's grey box. Now each staff member signs in at `/admin/login` with
their own email and password (through Supabase's built-in sign-in service) and
stays signed in until they press the new Sign out button in the admin menu.

Anyone not signed in who opens an admin address is sent to the login page.
Every admin page and the Approve button check the sign-in again on their own,
so the admin stays shut even if the first gate ever misses an address. If the
Supabase settings are missing, the admin says so and stays shut. The old
`ADMIN_SECRET` setting is no longer read and can be deleted from Vercel.

For now any account made in the Supabase dashboard counts as staff (roles come
in PP-46), so "Allow new users to sign up" must stay off there.
