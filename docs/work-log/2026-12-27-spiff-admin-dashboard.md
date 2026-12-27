## 2026-12-27 — Spiff up the Admin Dashboard

The admin home page used to be plain headings and bullet lists, one under
another. Now every section sits in its own rounded box (a "pod") with a soft
blue gradient and a dark 2px border. The three counts (Drafts Waiting, Results
Due, Games Published Today) sit side by side at the top as big numbers. AI Spend
shows the dollars large, a bar for how much of the monthly cap is used, and the
calls, over-cap and error counts as separate figures. The drafter, setup and
public-page lists show each name with its state as a small labelled tag, and
Newest Stories shows each headline with its source and time underneath.
Problems (a missing key, an unreadable table, a failed drafter, a game page
with nothing published) still show in red with their full message.

Nothing the dashboard counts or reads changed, and no other screen or public
page looks different. The test that checks colours now also checks that text
and borders are readable on both ends of the pod gradient; it caught one
shade that was a hair too dim, which is why the gradient starts a little paler.

**Review round 1 fixes.** Each game page in the Public Game Pages pod now has a small green "playing" label beside its name, like the ones in Setup Check; the game number, title, count and time sit on the line below. AI Spend and Setup Check now stack in one column beside Game Drafters Today, so a long drafter list no longer leaves large blank areas. I also ran the dashboard in a real browser against sample data (as admin and editor, at 400, 700, 1024 and 1440 pixels wide, with errors, 0%, 100% and 134% spend), and nothing overlapped, was cut off or scrolled sideways.
