# PressPlay Today — Phase One starter

> Where the News Becomes a Game · pressplay.today

A working Next.js + Supabase foundation for Phase One: real RSS ingestion,
attention-ranked story storage, a branded homepage, and the database schema for
games, plays, streaks, and predictions.

For a plain-English tour of everything built so far, read [docs/OVERVIEW.md](docs/OVERVIEW.md).

## What's here

```
data/feeds.json                  Your feed list (edit freely)
src/lib/ingest.js                RSS fetch → clean → score → upsert (headline+snippet+link ONLY)
src/lib/supabaseAdmin.js         Server-side Supabase client
scripts/ingest.mjs               CLI: npm run ingest | ingest:dry | ingest:local
scripts/sample/sample-feed.xml   Offline test fixture
src/app/page.jsx                 Homepage: top 20 stories by attention
src/app/admin/page.jsx           Private /admin page: top 50 stories of the last 48h + outlets per event (read-only)
src/proxy.js                     Gate that runs only on /admin: sends anyone not signed in to /admin/login
src/lib/adminAuth.js             The /admin sign-in decision (Supabase session; PP-45)
src/lib/adminStories.js          Counts distinct outlets per event for the /admin list
src/app/api/cron/ingest/route.js Vercel Cron endpoint (every 20 min)
src/lib/aiSpend.js               The one place AI calls are booked, capped ($10/month) and settled
src/lib/factSheets.js            Claude writes a private neutral fact sheet per event
src/app/api/cron/fact-sheets/    Vercel Cron endpoint for fact sheets (10 min after each ingest)
scripts/fact-sheets.mjs          CLI: npm run fact-sheets | fact-sheets:due
supabase/schema.sql              stories, games, profiles, plays, predictions + RLS
vercel.json                      Cron schedule
```

## Quick start

```bash
npm install
npm run ingest:local     # offline smoke test — parses the sample fixture
npm run ingest:dry       # fetches your real feeds, prints top stories, writes nothing
```

Then connect the database:

1. Create a free project at supabase.com → run `supabase/schema.sql` in the SQL editor.
2. `cp .env.example .env.local` and fill in the three Supabase keys.
3. `npm run ingest` — your first stories land in the `stories` table.
4. `npm run dev` — open http://localhost:3000 to see them ranked by attention.

## Deploy

Push to GitHub → import into Vercel → add the env vars → done. `vercel.json`
schedules ingestion every 20 minutes automatically (set `CRON_SECRET`).

## How ingestion works

For each feed: fetch → parse → **keep only headline, ≤280-char snippet, source
name, timestamp, and link** → drop items older than 48h → compute an attention
score → upsert on `guid` so re-runs never duplicate → group stories into
events → raise the score of stories several outlets cover. Feed failures are
per-feed and non-fatal.

The attention score (0–100, `attentionScore` in `src/lib/ingest.js`) is
freshness plus coverage: freshness is `80 * exp(-ageHours / 12)`, so at most
80; coverage adds 5 points for each outlet beyond the first on the story's
event, at most 20. A new story is scored on freshness alone, and
`boostAttention` adds the coverage once events are grouped.

**Copyright posture (do not weaken):** never display or publish full article
text or images: the site, the public API and games shown to players carry only
headline, snippet, facts, attribution and the link out. Full article text is
stored **privately** (the `story_bodies` table, server-only, kept 30 days) and
only for the outlets switched on (since PP-79 Dane's choice, the outlet is not asked first): each feed's `fullCopy.allowed` in
`data/feeds.json`, off by default. Never get around a paywall, a login or
robots.txt. Verify each publisher's RSS terms before production use; replace
or remove any feed on request.

## Attention score v2 ideas

Built: freshness plus multi-outlet coverage (the same event covered by
several outlets scores higher; see "How ingestion works"). Not built yet:
social share velocity, search trends, and your own click-through data.

## Next build steps (in order)

1. **Editorial queue** — the `/admin` page listing today's top stories exists
   (staff sign-in through Supabase); what remains is the editor picking Today's Five.
2. **AI game drafting** — send the chosen story's headline+snippet+source link
   to an LLM to draft quiz questions into `games` (status `draft`).
3. **Approval → publish** — editor reviews, edits, and flips status to
   `published`. Nothing ships without a human.
4. **Play UI** — quiz component with streaks, points, and the shareable
   ▶▶▷▶▶ result card (see the HTML prototypes for the exact design).
5. **Auth** — Supabase email/magic-link sign-in wired to `profiles`.

The clickable prototypes in `prototypes/` (`pressplay-homepage.html`,
`pressplay-directory.html`, `pressplay-story.html`) are the design spec for
steps 4–5. Open them straight in a browser — they have no build step.

Business and strategy documents live in `docs/`.
