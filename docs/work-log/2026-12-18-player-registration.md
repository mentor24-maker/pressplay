## 2026-12-18 — User Registration and Login (#60)

Readers can now make a free player account. The site header has a "Register to Play" button; it opens a sign-up page where a reader picks a display name, email and password. When it works they see a confirmation and a "Press Play" button that takes them to the games. Returning players sign in on a Sign in page, and once signed in the header shows their name with a Sign out link.

Behind it, each player has a sign-in account plus a small profile record holding their display name. If the profile cannot be saved, the account is removed so nothing half-made is left. Players are never staff: the admin area still turns them away. One thing to do before it works on the live site: the new profile columns in `supabase/schema.sql` must be run in Supabase.
