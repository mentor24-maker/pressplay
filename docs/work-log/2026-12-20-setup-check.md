## 2026-12-20 — Add a setup check for game keys to the admin dashboard

The admin dashboard now has a **Setup check** section, shown to admins only. It lists the four settings the games depend on (the Anthropic key, the Supabase service key, the Supabase address and the cron secret) and says "set" or "missing" for each. A missing one shows in red with a plain line on what stops working. It also checks that the games, plays and AI spend tables can be read.

Why it matters: a site missing a key used to show up as empty games. Now an admin sees the cause on the page. Only names and yes/no are shown, never a value or any part of one.
