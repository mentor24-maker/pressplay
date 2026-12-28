## 2026-12-28 — Add an Ask the Newsroom block and question inbox

Staff can now add an **Ask the Newsroom** block to any page they build. It shows
a short form where a reader sends the newsroom a question or story idea, with an
optional name and email. A thank-you replaces the form once it is sent, and if
something goes wrong the reader sees a plain message and keeps what they typed.

What readers send goes into a new private table that only the site's server can
read. A new admin page, **Reader Questions**, lists everything newest first, and
staff mark each one New, Following Up or Closed. Nothing sent is ever shown to
the public, no IP address is saved, and the text a reader types never goes into a
log.

The form is protected three ways: a hidden box that only a bot fills in (it gets
a thank-you and nothing is saved), a limit of 200 questions a day for the whole
site that holds even in a burst, and 5 in 10 minutes from one internet address.

**One step needs a person:** the live database needs the new table and function
before the form works. The SQL is in the pull request.
