## 2026-12-18 — Add a basic page builder for simple site pages (#53)

Until now, every page on the site had to be written by a programmer. Now staff
can build a simple page themselves. In the admin area, under Pages, they make a
new page with a title and an address, then add blocks to it: a heading, some
text, or a button that links somewhere. Each block can be moved up or down or
removed. When the page is ready they click Publish, and it appears at its own
address on the site (for example `/about`), inside the usual header and footer.
Unpublish makes the address say "Page not found" again.

A few safety rules came with it. A page's address can't be one the site
already uses (like `admin` or `know-your-city`), so a built page can never hide
a real one; a test fails if someone adds a new section to the site and forgets
to reserve its name. A button may only go to somewhere on this site or to a
secure `https://` address. Text is always shown as plain text, never as HTML.
Drafts are invisible to the public: the database itself only hands out
published pages.

One step is left for the owner after this merges: run `supabase/schema.sql` in
Supabase so the new `pages` table exists. Adding the game card and latest
headlines blocks and a Preview is the next ticket.

### Rework after review (#53)

Review found four things, all fixed. Addresses nobody has built a page for (typos, old links) now show "Page not found" even when the database cannot be read, instead of an error page. The "Add block" choice no longer snaps back to "Heading" after Save, so Add inserts what the dropdown shows. A second Save no longer complains that the page changed. Publish and Unpublish are disabled while there are unsaved edits, with a line saying why. A failed "New page" attempt keeps the title and address you typed.

**Second rework:** after Publish or Unpublish the editor kept an out-of-date "last changed" time, so the next Save was refused as "changed since you opened it" and the edit was lost. Publish and Unpublish now hand back the new time and the editor keeps it. A new test walks save, publish, edit, save.
