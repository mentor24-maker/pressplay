## 2026-12-27 — Add a missed stories report for each local outlet

Editors can now open a new admin page, Missed Stories (`/admin/coverage`, in the
menu after Sources). They pick one of the seven local outlets from a list, and
the page shows the news events other local outlets ran in the last 48 hours that
the chosen outlet has not run at all. Each row gives the headline (linked to the
first outlet that ran it), which other outlets ran it, how many, and when the
first one did, in Mountain time.

Why it matters: it shows an editor, at a glance, what their paper may have
missed. A story the outlet ran earlier than 48 hours ago counts as covered, and
national feeds never count. The page is honest about its limits: it only sees
what each feed carried and matches by wording, so it warns when the chosen
outlet has no recent stored stories, and says how many recent stories could not
be compared because they have no event yet.

It only reads; nothing is written to the database and no public page changes.

**Review round 1 fixes.** Each row is now built from every other local outlet's
story on the event, of any age, so the first outlet, headline, time and count are
the true ones; the 48 hours only decides which events are listed. The page no
longer says "No missed events" when nothing was compared, it counts the chosen
outlet's own stories with no event yet, it accepts stories dated up to an hour
ahead like the feed reader does, and an unknown outlet name gets its own sentence.
