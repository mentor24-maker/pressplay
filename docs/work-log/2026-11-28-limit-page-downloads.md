## 2026-11-28 — Limit the size and type of downloaded article pages (#16)

When PressPlay fetches an outlet's article page to keep its full text (only for outlets that have said yes, and none have yet), it used to read whatever came back, however big and whatever kind of file it was. A link pointing at a huge PDF or video could have filled the server's memory or held a connection open until the run timed out.

Now the reader checks that the reply is really a web page before reading it, and it stops at 2 MB. It also "hangs up" on any reply it is not going to use: a redirect, an error page, the wrong kind of file, or a page that is too big. Every refusal comes back as a short named error such as `not a web page (application/pdf), not read`. None of these errors ever contains the page's text.

New tests send fake replies whose contents are real streams. Each test checks the reader's choice and also that it hung up and stopped reading early.
