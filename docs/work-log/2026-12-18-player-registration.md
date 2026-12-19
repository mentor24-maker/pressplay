## 2026-12-18 — User Registration and Login (#60)

Readers can now make a free player account. The site header has a "Register to Play" button; it opens a sign-up page where a reader picks a display name, email and password. When it works they see a confirmation and a "Press Play" button that takes them to the games. Returning players sign in on a Sign in page, and once signed in the header shows their name with a Sign out link.

Behind it, each player has a sign-in account plus a small profile record holding their display name. If the profile cannot be saved, the account is removed so nothing half-made is left. Players are never staff: the admin area still turns them away. One thing to do before it works on the live site: the new profile columns in `supabase/schema.sql` must be run in Supabase.

**Rework (after review, Dane chose "keep instant sign-up, protect staff").** A review found that anyone could register an email the staff list expects and become an admin, or register a future editor's email before the invite went out. Now every self-made account is marked as a player in a part of the account only the server can write. A player is never made admin by the staff email list, and cannot register an email on that list. When an admin invites an address that already has a player account, an email goes out and the staff role is only given after that person follows the link and chooses a new password (so whoever made the account no longer has it). Smaller fixes: players can change only their display name in their own profile (not points or streak); sign-ups have a brake (a hidden trap field, five a person per ten minutes, sixty an hour for the whole site); the header updates at once after registering or signing out; the header name comes from the saved profile; a half-failed registration says the account exists and finishes the profile at next sign-in; and a Supabase outage no longer says "Email or password is wrong."

Two things for Dane before it works live: run the new lines in `supabase/schema.sql`, and in Supabase's Email Templates make the **Reset password** link `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Accept</a>` and add `https://<the site>/admin/accept` to the allowed Redirect URLs.

### Review round 3 fixes

- Registering no longer crashes after thousands of sign-ups (the per-address memory is cleared before it is filled).
- Accepting a staff role now checks, and reads back, its last step, and says so if it failed. It also signs out the account's other sessions first.
- A staff offer to a player account now carries a time stamp and expires after 7 days; Remove access also withdraws a waiting offer.
- The site-wide sign-up count refuses to register anyone if it cannot be read, and the schema back-fills old profiles' dates so they do not count as new sign-ups. Display names are capped at 40 characters in the database.
- Only a truly wrong password now says "Email or password is wrong."
