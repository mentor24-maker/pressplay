## 2026-12-28 — Add a community events calendar with staff approval

Readers can now send in local events. There is a new public page, **Events**
(`/events`), that lists upcoming events under a heading for each day, with a
form underneath for anyone to send one in: title, date and time, place, a short
description and an optional link.

Nothing a stranger sends goes live by itself. Each event waits in a new admin
page, **Community Events** (`/admin/events`), where an admin or editor presses
Approve or Decline. Only approved events appear on the public page, and an
approved event can still be declined later to take it down.

Why it mattered: the site had no way for the community to put its own events in
front of readers, and no safe way to let strangers add content. The page shows
times in Mountain time (the form's date box has no time zone, so the server
converts it, and it refuses the one hour that does not exist on the spring
clock-change day). Events drop off the list by themselves after midnight on
their day. To keep out bots and floods, the form has a hidden trap field, a
limit of 100 a day across the site and 5 in 10 minutes from one address (the
address is only held in memory, never saved). The database needs one new table
and one new function, which the pull request gives as SQL to run.

### Review fixes (second round)

Review found five problems and all are fixed. If the visitor's connection drops while sending an event, the form now stays on the page with everything typed and a plain message, instead of an error page. If staff press Approve or Decline while the staff-role lookup is failing, they now see an error message instead of a crashed page. A mistyped link such as `https:/example.com` is now refused on the form with a clear message, rather than being blamed on our side. Links that hide a user name (`https://cityhall.gov@evil.example`) are refused, so a link cannot pass for a city address while opening somewhere else. Line breaks typed in the description are now kept and shown on the public page.

### Second review round

- The new form's label and text-box styling is now tied to the events form alone, so the sign-in and register pages look exactly as before.
- The public list now works out the start of "today" from the calendar day, so on the two clock-change days (March 14 and November 7, 2027) an event is listed until midnight and gone after, not an hour off. Tests cover noon on both days.
