## 2026-12-18 — Let staff hide a story from the public site (#59)

Staff can now take a single story off the public site, for example one that is wrong, upsetting or broken, without deleting it. On the admin Stories page each story has a Hide button (and Unhide once hidden). A hidden story disappears from the home page, is never picked when the game drafters choose stories, and stays hidden even when the news feeds are collected again. The nightly clean-up of old stories also leaves hidden ones alone. The database needs one new column, added by running `supabase/schema.sql`. Games already drafted from a story are not pulled back; Unpublish in the Games manager does that.

Follow-up after review: the "Latest headlines" block on page-builder pages also skips hidden stories now, and Hide/Unhide refreshes those pages right away.
