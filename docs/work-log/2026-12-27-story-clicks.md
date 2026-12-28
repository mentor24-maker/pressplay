## 2026-12-27 — Count reader clicks through to each outlet's stories

PressPlay can now tell an outlet how many readers it sent them. When someone
follows "Read the source" on the home page, or a headline in a Latest Headlines
block on a published page, we save a tiny anonymous note: the day, a random id
that lives only in that reader's browser, and which story it was. We never save
a name, email, IP address or account. The same reader clicking the same story
twice in one day counts once; a different story, or the next day, counts again.

The outlet and headline are copied into the note at click time, so the counts
stay even after the story itself is cleaned up after 14 days. The browser only
says "story number 7"; the database looks up the outlet and headline itself, so
nobody can invent an outlet or a headline. (A script could still send false
clicks for a real story, up to the daily limit.) A right-click opens only the
browser's menu, so it is not counted; a left or middle click is. Browsers that ask not to be tracked, automated
browsers, other websites and preview copies of the site are left out, and no more
than 1,000 clicks are saved a day. The link opens the article at once either way.

Staff get a new page, Reader Clicks (`/admin/clicks`), right after Missed
Stories: the 30-day total, a table of outlets, and a searchable table of
stories. It says plainly how clicks are counted and when a day hit the limit.
The admin page preview does not count.

The live database needs the new table and function from `supabase/schema.sql`
before anything is counted; until then links still work and the page shows an
error.
