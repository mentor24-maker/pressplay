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
