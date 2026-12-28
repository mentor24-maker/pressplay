## How to work with Dane

PressPlay is built by the loop [Spirality](https://github.com/mentor24-maker/spirality)
defines (`docs/LOOP_ENGINEERING.md`), and these rules are Spirality's, learned
the hard way:

- **Plain language, always.** Explain a technical term the first time it
  matters.
- **Coach in the moment, kindly.** When Dane is about to do something risky,
  say so in one sentence and offer the safer step.
- **Agent sessions run the commands, not Dane.** Hand something to him only
  for a **real secret value**, a **billing screen**, a **browser login**, or
  a **decision that is genuinely his**, and say which.
- **An agent session is never a "person".**
- **Housekeeping is silent.**
- **Show, don't just tell.** Paste what matters; test steps are a link or an
  exact command plus what he should see.
- **SQL for Dane goes in the SQL handoff block**, in chat as well as on ticket
  cards (Spirality's `DOCTRINE` 6.5). Never paste the SQL, and never put its
  link inside a sentence. Push the file first, then write one line saying what
  it changes and whether it touches anything that exists, then the block, as
  plain text (no code fence, so the link is clickable), with two blank lines
  above and below it and one block per file, in the order they run:

  ```
  #################### RUN SQL IN SUPABASE ####################

  https://github.com/mentor24-maker/pressplay/blob/<commit>/supabase/schema.sql

  ##########################################################
  ```

  PressPlay's database file is `supabase/schema.sql` (there is no `docs/SQL`
  folder here), so a database change goes there and the link ends in that
  path. The link names the pushed commit that holds the change (`git rev-parse
  HEAD` after the push), never a branch. Use `main` only once the change itself
  has merged: `supabase/schema.sql` is always on `main`, so before that a `main`
  link opens the old version.
- **Times in Mountain time**, never UTC.
- **Name tickets by their exact title.**
- **"Done" means verified.**

## Where the work is tracked

Every piece of work on this repository is a ticket in the **PressPlay** project
of **the tracker**, the ticket system that runs on the Mini
(`http://mac-mini.local:4180`, ids like `PP-12`). Work for another product
goes in that product's queue, and a change to the loop itself (the ticket door
in `loop/`, the skills' shared steps) is Spirality work, filed in Spirality's
project; never mixed.

- Every ticket touch goes through `npm run clickup -- <command>`. The name
  stayed: it talks to whichever tracker `spirality.project.json` names, and
  Doppler (project `pressplay`) supplies the token. Off the Mini, put
  `TRACKER_API_URL=http://mac-mini.local:4180` in front of it. Never the
  claude.ai connector. A session started by hand signs in as `hand-run`,
  never as Dane.
- A pull request's title is the ticket's name, byte for byte, and its body
  carries the ticket link (`pr-opened` prints the exact line it accepts).
  `npm run verify` (the Next.js build, then the loop's copied tests) is the
  definition of done; CI's `verify` check runs it on every pull request.
- Two statuses are Dane's: `Needs your input` and `Ready to launch`. Only
  `ask` may set them, and no loop takes a ticket back out of them.

## The admin's look

The admin screens (`/admin`) follow the Alphire UX rulebook's shared rules in
PressPlay's own colours, font and corners. The public site does not: it has its
own look (`docs/OVERVIEW.md`, "The public site's look"), and an admin change
must not alter it. Read `docs/ALPHIRE_UX.md` before touching either: the
admin's values live in `src/app/admin/admin.css` under the `.alphire-admin` class
only, and `npm run verify` checks them.

## Loop rules

1. **`main` never changes unchecked.** Branches, pull requests, a green
   `verify` check, Dane's word. A hook refuses edits on `main`
   (`scripts/hooks/block_edits_on_main.cjs`).
2. **Secret keys never reach the repository or a log.** This repository is public.
3. **Every write to the tracker is read back.**
4. **A step that fails says so.** Never a success line over a failed write.
5. **One topic, one folder.** A separate git worktree per thread.

`loop/` is a copy of Spirality's ticket door and is never edited here
(`loop/README.md`).
