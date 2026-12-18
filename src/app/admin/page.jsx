/**
 * Admin dashboard (PP-44): drafts waiting, results due (published What
 * Happens Next? questions past their decision date with no result), games
 * published today (since midnight Mountain time) and the five newest stories. Read-only. Each item
 * reads on its own, so one failed read leaves the others working. Sign-in
 * checked in src/proxy.js and in ./gate.jsx.
 */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import { mountainMidnight } from "@/lib/mountainMidnight";
import { isResultDue, todayMountain } from "@/lib/whatHappensNext";
import { adminGate } from "./gate";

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

export default async function AdminDashboard() {
  const { refused, supabase } = await adminGate({ page: "dashboard", what: "see the dashboard" });
  if (refused) return refused;

  const [drafts, due, today, newest] = await Promise.all([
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
      .order("published_at", { ascending: false }).limit(NEWEST)),
  ]);

  return (
    <>
      <h1>Dashboard</h1>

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
