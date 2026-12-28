## 2026-12-28 — Tell PressPlay sessions how to hand Dane SQL

Dane has a standing rule for how SQL reaches him: a clearly marked "RUN SQL IN
SUPABASE" block holding a link to the file, never the SQL pasted into the chat.
The rule lived only in Spirality's documents, so a PressPlay session that never
opened them broke it on 28 December (links buried in sentences, SQL pasted).
The ticket door checks cards, but nothing checks a chat reply.

PressPlay's `CLAUDE.md`, which every session reads, now carries the rule under
"How to work with Dane": the block's exact shape, two blank lines around it,
plain text rather than a code fence, a link to a pushed commit and not a
branch. It names the source so the full reasoning is one lookup away. No code
changed.

Review caught that the example link ended in a `docs/SQL` folder copied from
another product. PressPlay keeps its database file at `supabase/schema.sql`, so
the example now points there and says so.

A second review noted that the rule still allowed a `main` link, and in
PressPlay the database file is always on `main`, so a link there would open the
old version without the change. The example now names the pushed commit, and
`main` is only for after the change has merged.
