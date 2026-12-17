/**
 * PressPlay Today — the private admin page (PP-21).
 *
 * Lists the highest-scoring stories published in the last 48 hours, each
 * with how many distinct outlets cover its event. Read-only: nothing here
 * writes to the database, except the Approve button on a drafted Know Your City
 * quiz (PP-37, src/app/admin/actions.js). The password check runs before this page, in
 * src/proxy.js, and again here, so the list stays shut even if the proxy
 * ever stops covering a path. Reads `stories`, `story_events` and `games`.
 */
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { GUID_BATCH } from "@/lib/batches";
import { outletCounts, readInPages } from "@/lib/adminStories";
import { adminRefusal } from "@/lib/adminAuth";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";
import { draftKnowYourCity, PAGE_PATH } from "@/lib/knowYourCity";
import { approveQuiz } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay admin", robots: { index: false, follow: false } };

const WINDOW_HOURS = 48;
const LIMIT = 50;

/** Run one `.in()` lookup in batches, every page of each; returns { rows } or { failed: {step, error} }. */
async function inBatches(step, values, query) {
  const res = await readInPages(values, query, { batch: GUID_BATCH });
  return res.error ? { failed: { step, error: res.error } } : { rows: res.rows };
}

async function readTopStories(supabase, since) {
  const top = await supabase
    .from("stories")
    .select("guid,title,url,source,category,attention,published_at")
    .gte("published_at", since)
    .order("attention", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(LIMIT);
  if (top.error) return { failed: { step: "read the top stories", error: top.error } };
  const stories = top.data || [];
  if (!stories.length) return { stories, counts: new Map() };

  // Each top story's event ...
  const own = await inBatches("read the top stories' events", stories.map((s) => s.guid), (guids) =>
    supabase.from("story_events").select("story_guid,event_key").in("story_guid", guids).order("story_guid"));
  if (own.failed) return own;
  const keys = [...new Set(own.rows.map((l) => l.event_key))];

  // ... every story on those events ...
  const members = await inBatches("read the other stories on those events", keys, (batch) =>
    supabase.from("story_events").select("story_guid,event_key").in("event_key", batch).order("story_guid"));
  if (members.failed) return members;

  // ... and the outlet of each one inside the same 48-hour window.
  const known = new Set(stories.map((s) => s.guid));
  const others = [...new Set(members.rows.map((l) => l.story_guid))].filter((g) => !known.has(g));
  const outlets = await inBatches("read the outlets on those events", others, (guids) =>
    supabase.from("stories").select("guid,source").in("guid", guids).gte("published_at", since).order("guid"));
  if (outlets.failed) return outlets;

  const counts = outletCounts([...stories, ...outlets.rows], [...own.rows, ...members.rows]);
  return { stories, counts };
}

export default async function Admin() {
  // The second lock: the proxy normally answers first, with the right status.
  const refusal = adminRefusal(process.env.ADMIN_SECRET, (await headers()).get("authorization"));
  if (refusal) {
    return (
      <main className="wrap">
        <h1>Admin: {refusal.status === 503 ? "not set up." : "password required."}</h1>
        <p className="sub">{refusal.body}</p>
      </main>
    );
  }

  const supabase = supabaseAdmin();
  // Safe to display: the NEXT_PUBLIC_ url, not a secret.
  const host = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "") || "not set";

  if (!supabase) {
    return (
      <main className="wrap">
        <h1>Admin: Supabase is not connected.</h1>
        <p className="sub">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to see the stories.
        </p>
      </main>
    );
  }

  const since = new Date(Date.now() - WINDOW_HOURS * 3600 * 1000).toISOString();
  const res = await readTopStories(supabase, since);

  if (res.failed) {
    const { step, error } = res.failed;
    return (
      <main className="wrap">
        <h1>Admin: a query failed.</h1>
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but could not {step}.
        </p>
        <div className="setup">
          <p><strong>{error.message}</strong>{error.code ? ` (${error.code})` : ""}</p>
        </div>
      </main>
    );
  }

  const { stories, counts } = res;
  let drafts = [];
  let draftsError = null;
  try { drafts = await draftKnowYourCity(supabase); } catch (err) { draftsError = err.message; }
  return (
    <main className="wrap">
      <h2>Know Your City drafts</h2>
      <p className="sub">
        A drafted quiz is never shown until you approve it. Approving puts it on <a href={PAGE_PATH}>{PAGE_PATH}</a>.
      </p>
      {draftsError && <p><strong>Could not read the drafts:</strong> {draftsError}</p>}
      {!draftsError && !drafts.length && <p className="sub">No drafts waiting.</p>}
      {drafts.map((g) => (
        <article className="story" key={g.id}>
          <div className="meta"><span className="chip">Draft {g.id}</span><span>{formatStoryTime(g.created_at)}</span></div>
          <ol style={{ margin: "0 0 12px 20px" }}>
            {g.payload.questions.map((q, i) => (
              <li key={i}>
                {q.question}
                <ul style={{ margin: "0 0 6px 18px", color: "#5A6690", fontSize: 14 }}>
                  {q.options.map((o, j) => <li key={j}>{j === q.answer ? <strong>{o} (answer)</strong> : o}</li>)}
                </ul>
              </li>
            ))}
          </ol>
          <form action={approveQuiz}>
            <input type="hidden" name="id" value={g.id} />
            <button type="submit" className="btn">Approve and publish</button>
          </form>
        </article>
      ))}
      <h1>Top stories, last {WINDOW_HOURS} hours</h1>
      <p className="sub">
        Up to {LIMIT} stories, highest score first. Read-only: nothing in this list changes anything.
      </p>
      {stories.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>Headline</th><th>Source</th><th>Published</th><th>Category</th><th>Score</th><th>Outlets on its event</th>
            </tr>
          </thead>
          <tbody>
            {stories.map((s) => (
              <tr key={s.guid} style={{ borderTop: "1px solid #ddd", verticalAlign: "top" }}>
                <td style={{ padding: "6px 8px 6px 0" }}>
                  <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                </td>
                <td style={{ padding: "6px 8px" }}>{s.source}</td>
                <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{formatStoryTime(s.published_at)}</td>
                <td style={{ padding: "6px 8px" }}>{categoryLabel(s.category)}</td>
                <td style={{ padding: "6px 8px" }}>{s.attention}</td>
                <td style={{ padding: "6px 8px" }}>{counts.get(s.guid) ?? 1}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!stories.length && (
        <p>
          No stories published in the last {WINDOW_HOURS} hours on <code>{host}</code>. (The query
          itself succeeded, so the connection is fine.)
        </p>
      )}
    </main>
  );
}
