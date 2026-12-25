/**
 * Admin dashboard (PP-44): drafts waiting, results due (published What
 * Happens Next? questions past their decision date with no result), games
 * published today (since midnight Mountain time), the five newest stories and,
 * for admins only, this month's AI spend (PP-54) and today's game drafter runs (PP-69) and a setup check (PP-73). Read-only. Each item
 * reads on its own, so one failed read leaves the others working. Sign-in
 * checked in src/proxy.js and in ./gate.jsx.
 */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import { mountainMidnight } from "@/lib/mountainMidnight";
import { isResultDue, todayMountain } from "@/lib/whatHappensNext";
import { MONTHLY_CAP_USD, PAGE_ROWS, monthOf, spentThisMonth } from "@/lib/factSheets";
import { summarizeSpend } from "@/lib/aiSpendSummary";
import { schemaHint } from "@/lib/schemaHint";
import { readDrafterRuns, outcomeLabel } from "@/lib/drafterRuns";
import { publicGamePages } from "@/lib/publicGamePages";
import { checkSetup, SETUP_TABLES } from "@/lib/setupCheck";
import { adminGate } from "./gate";
import TitleRow from "./TitleRow";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay admin", robots: { index: false, follow: false } };

const NEWEST = 5;

/** Run a read that returns { count } or { data }; never throws. */
async function safely(read) {
  try {
    const res = await read();
    return res.error ? { error: res.error.message } : res;
  } catch (err) {
    return { error: err.message };
  }
}

function Failed({ what, error }) {
  return <p><strong>Could not read {what}:</strong> {error}</p>;
}

/** This month's AI spend: dollars, and the calls counted by outcome. Admins only; never throws. */
async function readAiSpend(supabase) {
  try {
    const now = Date.now();
    const rows = [];
    for (let from = 0; ; from += PAGE_ROWS) {
      const { data, error } = await supabase.from("ai_spend").select("outcome").eq("month", monthOf(now))
        .order("id", { ascending: true }).range(from, from + PAGE_ROWS - 1);
      if (error) return { error: error.message };
      rows.push(...(data || []));
      if (!data || data.length < PAGE_ROWS) break;
    }
    return { month: monthOf(now), spent: await spentThisMonth(supabase, now), ...summarizeSpend(rows) };
  } catch (err) {
    return { error: err.message };
  }
}

/** Can each game table be read? One no-rows count per table; never throws. */
async function readTables(supabase) {
  return Promise.all(SETUP_TABLES.map(async (table) => {
    try {
      const { error } = await supabase.from(table).select("*", { count: "exact", head: true });
      return { table, error: error ? { hint: schemaHint(error), message: error.message } : null };
    } catch (err) {
      return { table, error: { hint: "", message: err.message } };
    }
  }));
}

export default async function AdminDashboard() {
  const { refused, supabase, role } = await adminGate({ page: "dashboard", what: "see the dashboard" });
  if (refused) return refused;

  const [drafts, due, today, newest, ai, runs, pages, tables] = await Promise.all([
    // Every draft game, as the Games page lists under Status: Draft.
    safely(() => supabase.from("games").select("id", { count: "exact", head: true }).eq("status", "draft")),
    // Published predictions whose decision day has come and that have no result yet.
    safely(async () => {
      const res = await supabase.from("games").select("id,type,payload").eq("type", "predict").eq("status", "published");
      if (res.error) return res;
      const day = todayMountain();
      return { count: (res.data || []).filter((g) => isResultDue(g, day)).length };
    }),
    safely(() => supabase.from("games").select("id", { count: "exact", head: true })
      .eq("status", "published").gte("published_at", mountainMidnight())),
    safely(() => supabase.from("stories").select("guid,title,url,source,published_at")
      .is("hidden_at", null).order("published_at", { ascending: false }).limit(NEWEST)),
    role === "admin" ? readAiSpend(supabase) : null,
    role === "admin" ? readDrafterRuns(supabase) : null,
    publicGamePages(supabase),
    role === "admin" ? readTables(supabase) : null,
  ]);

  return (
    <>
      <TitleRow title="Dashboard" />

      <h2>Drafts waiting</h2>
      {drafts.error ? <Failed what="the drafts" error={drafts.error} /> : (
        <p><strong>{drafts.count ?? 0}</strong> · <Link href="/admin/games?status=draft">Open drafts</Link></p>
      )}

      <h2>Results due</h2>
      {due.error ? <Failed what="the results due" error={due.error} /> : (
        <p><strong>{due.count ?? 0}</strong> past their decision date with no result · <Link href="/admin/games?type=predict&status=published">Record results</Link></p>
      )}

      <h2>Games published today</h2>
      {today.error ? <Failed what="today's games" error={today.error} /> : (
        <p><strong>{today.count ?? 0}</strong> since midnight Mountain time · <Link href="/admin/games">Open Games</Link></p>
      )}

      {ai && (
        <>
          <h2>AI spend this month</h2>
          {ai.error ? <Failed what="the AI spend" error={ai.error} /> : (
            <>
              <p><strong>${ai.spent.toFixed(2)} of ${MONTHLY_CAP_USD.toFixed(2)}</strong> spent ({Math.round((ai.spent / MONTHLY_CAP_USD) * 100)}%)</p>
              <p>{ai.calls} {ai.calls === 1 ? "call" : "calls"} · {ai.overCap} over the cap · {ai.errors} ended with an error</p>
              <p className="sub">Counting {ai.month}, the calendar month in UTC: the cap resets at 00:00 UTC on the 1st, which is 5 pm the evening before in Mountain time. A call still running counts at its worst-case booking until it finishes.</p>
            </>
          )}
        </>
      )}

      {runs && (
        <>
          <h2>Game drafters today</h2>
          {runs.error ? (
            <p><strong>Could not read the drafter runs:</strong> {schemaHint(runs.error) || runs.error.message}</p>
          ) : (
            <ul>
              {runs.lines.map((l) => (
                <li key={l.drafter}>
                  <code>{l.drafter}</code> · {l.ranAt ? `${formatStoryTime(l.ranAt)} · ` : ""}
                  {l.outcome === "failed" ? <strong style={{ color: "var(--ink-error)" }}>{outcomeLabel(l.outcome)}{l.error ? `: ${l.error}` : ""}</strong>
                    : <>{outcomeLabel(l.outcome, MONTHLY_CAP_USD)}{l.summary ? `: ${l.summary}` : ""}{l.outcome === "capped" && l.error ? ` (${l.error})` : ""}</>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tables && (
        <>
          <h2>Setup check</h2>
          <ul>
            {checkSetup(process.env).map((k) => (
              <li key={k.name}>
                <code>{k.name}</code> ·{" "}
                {k.set ? "set" : <strong style={{ color: "var(--ink-error)" }}>missing: {k.breaks}</strong>}
              </li>
            ))}
            {tables.map((t) => (
              <li key={t.table}>
                <code>{t.table}</code> table ·{" "}
                {t.error ? <strong style={{ color: "var(--ink-error)" }}>could not be read: {t.error.hint || t.error.message}</strong> : "can be read"}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Public game pages</h2>
      <ul>
        {pages.map((p) => (
          <li key={p.slug}>
            <Link href={p.href}>{p.name}</Link> ·{" "}
            {p.error ? <strong style={{ color: "var(--ink-error)" }}>Could not read {p.name}: {schemaHint({ code: p.errorCode }) || p.error}</strong>
              : p.playing ? (
                <>
                  <Link href={`/admin/games/${p.playing.id}`}><code>{p.playing.id}</code></Link> · {p.playing.title}
                  {p.playing.count > 1 ? ` (${p.playing.count} questions shown)` : ""}
                  {p.playing.publishedAt ? ` · ${formatStoryTime(p.playing.publishedAt)}` : ""}
                </>
              ) : (
                <strong style={{ color: "var(--ink-error)" }}>Nothing published: players see “{p.empty}.” <Link href={p.draftsHref}>Open drafts</Link></strong>
              )}
          </li>
        ))}
      </ul>

      <h2>Newest stories</h2>
      {newest.error ? <Failed what="the newest stories" error={newest.error} /> : (
        <>
          {!(newest.data || []).length && <p className="sub">No stories yet.</p>}
          <ul>
            {(newest.data || []).map((s) => (
              <li key={s.guid}>
                <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> · {s.source} · {formatStoryTime(s.published_at)}
              </li>
            ))}
          </ul>
          <p><Link href="/admin/stories">Open Stories</Link></p>
        </>
      )}
    </>
  );
}
