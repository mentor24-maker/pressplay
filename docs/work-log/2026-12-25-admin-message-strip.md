## 2026-12-25 — Show every PressPlay admin result in one message strip

Before, each button and form on the admin screens printed its own result next
to itself, using the same little piece of code copied into several files. A
result could end up buried in a table row, and when the row disappeared (a
story hidden, a game retired) the message went with it.

Now every result shows once, in one strip at the top of the admin screen, in
plain words that name the thing: which story, game, person or page. An error
stays until you close it; a success closes by itself after four seconds; a
Save shows a small card that fades after three. A slow job such as Draft Now
keeps its "Drafting…" line until the run ends, however it ends. If one message
pushes an error off the strip, the error is written again in red beside its own
form until you close it or try again, so a failure is never lost. Removing
someone's access says so once, and not again when you reload.

The strip stays in view while you scroll, so a message in a long table is
visible where you are and a save never jumps the page. The sign-in, register and
accept pages keep their error beside the form because they have no admin frame
yet. The public site is untouched. A new test fails if any admin form draws a
result of its own.

### Sent back once, fixed

Review found four real faults, all now fixed:

- **Results lost when a button vanished.** Publish, Unpublish, Retire and a player's Remove redraw the page without the button, and the button was the thing that told the strip the result. Now the action itself reports to the strip, so the result shows whether or not the button is still there.
- **The strip hid behind the site's header** once the page was scrolled. It now sticks just under the header, at any screen width.
- **"Access removed" came back** after another action and a reload. The page now clears its own marker properly, so it is said once.
- **A slow step's "Drafting…" line could be lost** when another message covered it. The strip now remembers every step still running and puts the line back when the message on top closes.

What was checked, and how: the real admin screens were opened in Chrome against a made-up local stand-in for the database (no live data). Seen working there: Hide and Unhide on Stories (named, closes by itself, visible under the header when scrolled, also at phone width); Publish, Unpublish and Retire on Games (each result stays after its button is gone); Remove Access on Users (said once, gone after a reload); Send Invite. A player's Remove showed its result too, but the stand-in could not finish that removal, so it showed an error rather than a success. The "Drafting…" fix was not tried in the browser (Draft Now needs the live AI service); it is covered by new tests of the rule file only.

### Second review round

The Games page crashed when a "What Happens Next?" question was published, because one form named an action that did not exist in it; it now uses the right one, and a new test checks that every form hands the strip an action it really has. The "Working…" line did not show while a step ran, because React holds back changes sent from inside a form's action until the action ends; the strip's messages now live in a small store of their own that shows each change at once. Finally, an error whose own form is no longer on the page (you moved to another screen, or the row went away) is no longer lost when a newer message closes: it returns to the strip and stays until its ×. All three were checked in a real browser with made-up data and slowed replies.

Third review round: the sign-in, register and accept pages no longer draw the strip, and its messages are emptied when someone arrives there, so an error left open before Sign Out never greets the next person. Wide tables on Stories, Users, Players, Sources and Pages now scroll inside their own box, so on a phone the page no longer moves sideways and a row's message stays on screen.
