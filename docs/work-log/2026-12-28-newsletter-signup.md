## 2026-12-28 — Add a newsletter signup block with subscriber export

Staff can now add a **Newsletter Signup** block to any page they build. It shows
an email box, one plain sentence saying what the reader is agreeing to, and a
Sign Up button. The sentence is set by staff and a page cannot be saved without
it. A thank-you replaces the form after signing up; it does not promise a
confirmation email, because PressPlay sends no email at all.

Each signup goes into a new private list that only the site's server can read.
Each address is kept once, whatever its capital letters: signing up again changes
nothing and shows the same thank-you, so nobody can use the form to find out who
is already on the list. The list also keeps the page the reader signed up on and
the exact sentence they saw, and that wording stays fixed even if staff change the
sentence later. If staff change it while a reader has the page open, the reader
is asked to reload instead of agreeing to words they never saw.

A new admins-only page, **Subscribers**, lists everyone newest first with a
search box. **Remove** asks first, naming the address, and deletes the row for
good. **Download CSV** gives the whole list (not just what a search is showing,
and past 1,000 rows) for the mail service Dane already uses. Text that starts
with `=`, `+`, `-` or `@` gets an apostrophe first, so a spreadsheet never runs a
stranger's text as a formula. Editors see no Subscribers link and are refused the
page, the removal and the download.

The form has a hidden box only a bot fills in, a limit of 500 new addresses a day
for the whole site that holds even in a burst, and 5 tries in 10 minutes from one
internet address. No internet address is saved and no email address is written
to a log.

**One step needs a person:** the live database needs the new table and function
before the form works. The SQL is in the pull request.
