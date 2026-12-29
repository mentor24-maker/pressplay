## 2026-12-28 — Check that public sign-ups are switched off in Supabase

The admin dashboard's Setup Check now has a line for public sign-ups. It asks Supabase, each time an admin opens the dashboard, whether "Allow new users to sign up" is off, and shows one of three results: off, on (in red, with what to do), or could not be read (in red, with the reason). Only a clear "off" from Supabase counts as off. If Supabase is slow or does not answer, the rest of the dashboard still loads.

Inviting someone who already has a confirmed account and is not on staff now works the same way for every such account: no staff row is written at once. The offer is saved, an email goes out, and the person becomes staff only after following the link and choosing a new password. The messages no longer call these accounts "player accounts", because they may have been made another way.

Brand-new invites, invites sent again, the register page and people already on staff are unchanged.
