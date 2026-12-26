## 2026-12-25 — Ask before anything is removed in PressPlay's admin, in one shared dialog

Until now the admin asked "are you sure?" three different ways: the browser's own grey box (publishing a satire game, Unpublish, Retire), a question tucked inside the row (removing a player), and not at all (Remove Access on the Users page, where one click took a person's access away).

Now they all ask the same way: a dialog in PressPlay's own look, in the middle of the screen. It names the game or person and says what will happen. Retire and the removals have a red go-ahead button, Approve and Publish is green, Unpublish is blue, and Cancel is white. Cancel, the × in the corner and the Escape key all close it and change nothing, and the keyboard cannot wander off behind it.

The server was also told to refuse a Remove Access that did not come through the dialog, the same way it already refused an unconfirmed player removal, so nothing but a deliberate click can take access away. The public site is untouched.

**Review fixes.** Four things the review found are fixed. The questions now name the game number as well as its title, because the daily games share one title and a click on the wrong card would not have been noticed. After Remove Access the page address now carries only the person's id, never their email, and the page looks the email up itself, so no email reaches a log and a made-up link can no longer put its own words in the green message. A very long email now wraps inside the dialog instead of pushing the × out of the box on a phone. And after a step ends, the keyboard goes back to the button that opened the dialog, if that button is still on the page.
