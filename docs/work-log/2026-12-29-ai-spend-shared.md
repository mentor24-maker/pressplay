## 2026-12-29 — Move the nine copies of the AI spending check into one file

Every time PressPlay asks Claude for something (a fact sheet, a quiz, a poll,
the satire, headline, neighborhood and prediction games, the daily news quiz,
or a lesson update), the same three steps happen: the call is written down in
the private `ai_spend` table at the most it could cost, the month's total is
read back and the call is dropped if it would pass the $10 cap, and afterwards
the entry is corrected to what the call really cost. Those steps were written
out nine separate times.

They now live in one new file, `src/lib/aiSpend.js`, along with the cap itself
and the rule for what counts as "this month". The nine callers use it, and each
one still reacts to a failure exactly as before (some report a failed step,
the lesson update only logs). Nothing visible changes: same cap, same prices,
same messages, same order (book first, then check), which is what stops two
runs at the same moment from both slipping under the cap.

A new test reads every file under `src/` and fails if any file other than
`aiSpend.js` writes to `ai_spend`, so a tenth copy cannot creep in. The reason
for doing this now: the next ticket gives each newsroom its own cap, and that
is much safer to get right in one place than in nine.

**Review fix:** review found that when the database refused a booking but sent
back an empty error message, the callers read that as "no error" and still
asked the AI, so that call was never counted toward the cap. The shared file
now always gives a reason when a booking or a settle fails, and new tests
cover an empty and a missing message, including one through the poll drafter.
