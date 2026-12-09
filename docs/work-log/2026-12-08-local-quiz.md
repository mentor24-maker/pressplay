## 2026-12-08 — Draft a daily Know Your City quiz from local stories (#30)

PressPlay can now write its first local game. A new command,
`npm run local-quiz`, takes the best Denver Post stories of the last two days
and asks Claude for a 3-to-5 question multiple-choice quiz called "Know Your
City". Each question has a one-line explanation and a link to the story it
came from. The quiz is saved as a draft that nobody sees until an editor
approves it.

A few rules keep it honest and cheap. Claude only sees each story's headline
and short summary, because the Denver Post hasn't given permission to use full
articles, so it's told to ask only what those say. Every link is copied from
PressPlay's own story records, never from Claude's answer, so it always points
to a real local story. A question that names a story Claude wasn't given is
thrown out, and if fewer than three good questions are left, nothing is saved.
It drafts at most one quiz a day (Mountain time), and it draws on the same $10
a month Claude budget as the fact sheets, checked before every call.
