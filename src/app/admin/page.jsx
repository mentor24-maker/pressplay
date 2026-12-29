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
import { PAGE_ROWS } from "@/lib/factSheets";
import { MONTHLY_CAP_USD, monthOf, spentThisMonth } from "@/lib/aiSpend";
import { needNewsroom } from "@/lib/newsrooms";
import { summarizeSpend } from "@/lib/aiSpendSummary";
import { schemaHint } from "@/lib/schemaHint";
import { readDrafterRuns, outcomeLabel } from "@/lib/drafterRuns";
import { readLastRun } from "@/lib/pointsCatchUp";
import { publicGamePages } from "@/lib/publicGamePages";
import { checkSetup, checkSignupSwitch, SETUP_TABLES } from "@/lib/setupCheck";
import { supabaseSettings } from "@/lib/supabaseServer";
import { adminGate } from "./gate";
import TitleRow from "./TitleRow";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay Admin", robots: { index: false, follow: false } };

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

/** This month's AI spend of ONE newsroom (the signed-in admin's own): dollars, and the calls counted by outcome. Admins only; never throws. */
async function readAiSpend(supabase, newsroomId) {
  try {
    needNewsroom(newsroomId);
    const now = Date.now();
    const rows = [];
    for (let from = 0; ; from += PAGE_ROWS) {
      const { data, error } = await supabase.from("ai_spend").select("outcome").eq("month", monthOf(now)).eq("newsroom_id", newsroomId)
        .order("id", { ascending: true }).range(from, from + PAGE_ROWS - 1);
      if (error) return { error: schemaHint(error) || error.message };
      rows.push(...(data || []));
      if (!data || data.length < PAGE_ROWS) break;
    }
    return { month: monthOf(now), spent: await spentThisMonth(supabase, newsroomId, now), ...summarizeSpend(rows) };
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
  const { refused, supabase, role, newsroomId } = await adminGate({ page: "dashboard", what: "see the dashboard" });
  if (refused) return refused;

  const [drafts, due, today, newest, ai, runs, pointsRun, pages, tables, signups] = await Promise.all([
    // Every draft game, as the Games page lists under Status: Draft.
    safely(() => supabase.from("games").select("id", { count: "exact", head: true }).eq("status", "draft").eq("newsroom_id", newsroomId)),
    // Published predictions whose decision day has come and that have no result yet.
    safely(async () => {
      const res = await supabase.from("games").select("id,type,payload").eq("type", "predict").eq("status", "published").eq("newsroom_id", newsroomId);
      if (res.error) return res;
      const day = todayMountain();
      return { count: (res.data || []).filter((g) => isResultDue(g, day)).length };
    }),
    safely(() => supabase.from("games").select("id", { count: "exact", head: true })
      .eq("status", "published").eq("newsroom_id", newsroomId).gte("published_at", mountainMidnight())),
    safely(() => supabase.from("stories").select("guid,title,url,source,published_at")
      .is("hidden_at", null).order("published_at", { ascending: false }).limit(NEWEST)),
    role === "admin" ? readAiSpend(supabase, newsroomId) : null,
    role === "admin" ? readDrafterRuns(supabase) : null,
    role === "admin" ? readLastRun(supabase) : null,
    publicGamePages(supabase),
    role === "admin" ? readTables(supabase) : null,
    role === "admin" ? checkSignupSwitch(supabaseSettings()).catch(() => ({ state: "unreadable", reason: "the check failed" })) : null,
  ]);

  const pct = ai && !ai.error ? Math.round((ai.spent / MONTHLY_CAP_USD) * 100) : 0;

  return (
    <>
      <TitleRow title="Dashboard" />

      <div className="pod-counts">
        <section className="pod">
          <h2>Drafts Waiting</h2>
          {drafts.error ? <Failed what="the drafts" error={drafts.error} /> : (
            <>
              <p className="pod-figure">{drafts.count ?? 0}</p>
              <p className="pod-note"><Link href="/admin/games?status=draft">Open Drafts</Link></p>
            </>
          )}
        </section>

        <section className="pod">
          <h2>Results Due</h2>
          {due.error ? <Failed what="the results due" error={due.error} /> : (
            <>
              <p className="pod-figure">{due.count ?? 0}</p>
              <p className="pod-note">past their decision date with no result</p>
              <p className="pod-note"><Link href="/admin/games?type=predict&status=published">Record Results</Link></p>
            </>
          )}
        </section>

        <section className="pod">
          <h2>Games Published Today</h2>
          {today.error ? <Failed what="today's games" error={today.error} /> : (
            <>
              <p className="pod-figure">{today.count ?? 0}</p>
              <p className="pod-note">since midnight Mountain time</p>
              <p className="pod-note"><Link href="/admin/games">Open Games</Link></p>
            </>
          )}
        </section>
      </div>

      <div className="pod-grid">
        {runs && (
          <section className="pod">
            <h2>Game Drafters Today</h2>
            {runs.error ? (
              <p><strong>Could not read the drafter runs:</strong> {schemaHint(runs.error) || runs.error.message}</p>
            ) : (
              <ul className="pod-list">
                {runs.lines.map((l) => (
                  <li key={l.drafter}>
                    <code>{l.drafter}</code>
                    {l.outcome === "failed" ? <strong className="text-error">{outcomeLabel(l.outcome)}{l.error ? `: ${l.error}` : ""}</strong>
                      : <span className="pod-state">{outcomeLabel(l.outcome, MONTHLY_CAP_USD)}</span>}
                    {l.outcome !== "failed" && (l.ranAt || l.summary || (l.outcome === "capped" && l.error)) && (
                      <span className="pod-detail">
                        {l.ranAt ? formatStoryTime(l.ranAt) : ""}{l.ranAt && l.summary ? " · " : ""}{l.summary ? l.summary : ""}{l.outcome === "capped" && l.error ? ` (${l.error})` : ""}
                      </span>
                    )}
                    {l.outcome === "failed" && l.ranAt && <span className="pod-detail">{formatStoryTime(l.ranAt)}</span>}
                  </li>
                ))}
              </ul>
            )}
            {pointsRun && (
              <>
                <h3>Points Catch-Up</h3>
                {pointsRun.error ? (
                  <p><strong>Could not read the last points run:</strong> {schemaHint({ message: pointsRun.error }) || pointsRun.error}</p>
                ) : !pointsRun.row ? (
                  <p className="pod-note">Has not run yet. It runs once a day, after midnight Mountain time.</p>
                ) : pointsRun.row.outcome === "failed" ? (
                  <p><strong className="text-error">FAILED{pointsRun.row.error ? `: ${pointsRun.row.error}` : ""}</strong>{" "}
                    <span className="pod-detail">{formatStoryTime(pointsRun.row.ran_at)}</span></p>
                ) : (
                  <p><span className="pod-state">{outcomeLabel(pointsRun.row.outcome)}</span>{" "}
                    <span className="pod-detail">{formatStoryTime(pointsRun.row.ran_at)}{pointsRun.row.summary ? ` · ${pointsRun.row.summary.replace(/ next:[0-9a-f-]{36}$/, "")}` : ""}</span></p>
                )}
              </>
            )}
          </section>
        )}

        {(ai || tables) && (
          <div className="pod-stack">
            {ai && (
              <section className="pod">
                <h2>AI Spend This Month</h2>
                {ai.error ? <Failed what="the AI spend" error={ai.error} /> : (
                  <>
                    <p className="pod-figure">${ai.spent.toFixed(2)}</p>
                    <p className="pod-note">of ${MONTHLY_CAP_USD.toFixed(2)} spent ({pct}%)</p>
                    <progress className="pod-bar" max="100" value={Math.min(100, Math.max(0, pct))} aria-label={`${pct}% of the monthly cap spent`}>{pct}%</progress>
                    <dl className="pod-facts">
                      <div><dt>{ai.calls === 1 ? "call" : "calls"}</dt><dd>{ai.calls}</dd></div>
                      <div><dt>over the cap</dt><dd>{ai.overCap}</dd></div>
                      <div><dt>ended with an error</dt><dd>{ai.errors}</dd></div>
                    </dl>
                    <p className="sub">Counting {ai.month}, the calendar month in UTC: the cap resets at 00:00 UTC on the 1st, which is 5 pm the evening before in Mountain time. A call still running counts at its worst-case booking until it finishes.</p>
                  </>
                )}
              </section>
            )}

            {tables && (
              <section className="pod">
                <h2>Setup Check</h2>
                <ul className="pod-list">
                  {checkSetup(process.env).map((k) => (
                    <li key={k.name}>
                      <code>{k.name}</code>
                      {k.set ? <span className="pod-state pod-state-ok">set</span> : <strong className="text-error">missing: {k.breaks}</strong>}
                    </li>
                  ))}
                  {signups && (
                    <li>
                      <span>Public sign-ups</span>
                      {signups.state === "off" ? <span className="pod-state pod-state-ok">off</span>
                        : signups.state === "on" ? <strong className="text-error">on: in Supabase, under Authentication, turn off “Allow new users to sign up”</strong>
                        : <strong className="text-error">could not be read: {signups.reason}</strong>}
                    </li>
                  )}
                  {tables.map((t) => (
                    <li key={t.table}>
                      <span><code>{t.table}</code> table</span>
                      {t.error ? <strong className="text-error">could not be read: {t.error.hint || t.error.message}</strong> : <span className="pod-state pod-state-ok">can be read</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

          </div>
        )}

        <section className="pod pod-wide">
          <h2>Public Game Pages</h2>
          <ul className="pod-list">
            {pages.map((p) => (
              <li key={p.slug}>
                <Link href={p.href}>{p.name}</Link>
                {p.playing && <span className="pod-state pod-state-ok">playing</span>}
                {p.error ? <strong className="text-error">Could not read {p.name}: {schemaHint({ code: p.errorCode }) || p.error}</strong>
                  : p.playing ? (
                    <span className="pod-detail">
                      <Link href={`/admin/games/${p.playing.id}`}><code>{p.playing.id}</code></Link> · {p.playing.title}
                      {p.playing.count > 1 ? ` (${p.playing.count} questions shown)` : ""}
                      {p.playing.publishedAt ? ` · ${formatStoryTime(p.playing.publishedAt)}` : ""}
                    </span>
                  ) : (
                    <strong className="text-error">Nothing published: players see “{p.empty}.” <Link href={p.draftsHref}>Open Drafts</Link></strong>
                  )}
              </li>
            ))}
          </ul>
        </section>

        <section className="pod pod-wide">
          <h2>Newest Stories</h2>
          {newest.error ? <Failed what="the newest stories" error={newest.error} /> : (
            <>
              {!(newest.data || []).length && <p className="sub">No stories yet.</p>}
              <ul className="pod-list pod-stories">
                {(newest.data || []).map((s) => (
                  <li key={s.guid}>
                    <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                    <span className="pod-detail">{s.source} · {formatStoryTime(s.published_at)}</span>
                  </li>
                ))}
              </ul>
              <p><Link href="/admin/stories">Open Stories</Link></p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
