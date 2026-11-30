## 2026-11-30 — Show homepage story times in a stated time zone (#28)

Each story on the homepage shows when it was published. That time was worked
out on Vercel's server, whose clock runs on UTC (London-ish time, no daylight
saving), and nothing said so, so a reader in Denver saw a time seven hours off
with no clue why.

Now one small helper, `src/lib/storyTime.js`, turns a story's time into
Mountain time and names the zone: `Nov 30, 2026, 11:00 AM MST` in winter,
`MDT` in summer. The time-zone database decides which, so the switch in March
and November needs no code change. If a story has no date, or a broken one,
the page leaves the time off instead of printing "Invalid Date".

The homepage and the private admin page both use that one helper, so they can
never disagree. The admin table gained a **Published** column to show it. A
test checks the winter and summer cases, a late-evening time that is already
"tomorrow" in UTC, and the blank cases.
