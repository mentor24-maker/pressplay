## 2026-12-18 — Add staff registration by invitation from an admin Users page (#44)

Admins can now bring people in without touching the Supabase dashboard. The
Users page lists everyone on staff (with "Invited" until they first sign in),
sends an invite by email, switches someone between admin and editor, and
removes someone's access. It refuses to let you remove or demote yourself, or
the last admin, and says why in plain words.

The invite email's link opens a new page, `/admin/register`, where the person
types a password twice and lands in the admin. That page is the only new address
open without signing in, and there is still no way to sign up without an
invite. Every Users action checks it is an admin asking, and reads back what it
wrote.

Two settings are still the owner's in the Supabase dashboard (the allowed
return address and the invite email's link); `docs/OVERVIEW.md` has the exact
text.

**Review round 1:** Inviting someone whose invite never finished (the link expired) now sends a fresh invite email instead of doing nothing, and keeps their role. If setting the password fails after the link was used, pressing the button again works, because the person is already signed in. A failure reading the staff list now shows a plain message instead of an error screen. "Access removed" now stays visible above the table after the person's row disappears.

**Review round 2:** The password retry is now tied to the person whose first try failed (a short-lived cookie holds their id), so an old or used invite link can no longer change the password of whoever is signed in; it shows "This invite link is not valid any more." An invite is sent again only to an account that has not confirmed its email, so accounts made by hand in Supabase can be given a role from the page. An admin can no longer invite their own email, and removing or demoting someone who is an admin through STAFF_ADMIN_EMAILS now says plainly that the setting must change instead of reporting a success that did nothing.
