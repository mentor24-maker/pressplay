/**
 * PressPlay Today — admin Sources (PP-55).
 *
 * Read-only: lists every feed in data/feeds.json with how many of its stories
 * were added in the last 24 hours and when its newest story was published, and
 * flags a feed that has gone quiet. Reads `stories` only; writes nothing.
 * The rules are in src/lib/adminSources.js.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";
import { countBySource, sourceRows, QUIET_HOURS, QUIET_MESSAGE } from "@/lib/adminSources";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";

const PAGE = 1000;

/** Every story added since `since`, source only, read in pages. */
async function readRecent(supabase, since) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const res = await supabase.from("stories").select("source").gte("created_at", since)
      .order("created_at", { ascending: false }).range(from, from + PAGE - 1);
    if (res.error) return { failed: { step: "count the stories added in the last 24 hours", error: res.error } };
    all.push(...(res.data || []));
    if ((res.data || []).length < PAGE) return { rows: all };
  }
}

/** The newest published_at of each feed's stories: Map(source -> time). */
async function readNewest(supabase, feeds) {
  const newest = new Map();
  for (const feed of feeds) {
    const res = await supabase.from("stories").select("published_at").eq("source", feed.name)
      .order("published_at", { ascending: false }).limit(1);
    if (res.error) return { failed: { step: `read the newest story of ${feed.name}`, error: res.error } };
    if (res.data?.[0]?.published_at) newest.set(feed.name, res.data[0].published_at);
  }
  return { newest };
}

export default async function AdminSources() {
  const { refused, supabase } = await adminGate({ page: "sources", what: "see the sources" });
  if (refused) return refused;
  const host = supabaseHost();
  const { feeds } = JSON.parse(readFileSync(path.join(process.cwd(), "data", "feeds.json"), "utf8"));

  const since = new Date(Date.now() - QUIET_HOURS * 3600 * 1000).toISOString();
  const recent = await readRecent(supabase, since);
  const newest = recent.failed ? recent : await readNewest(supabase, feeds);
  const failed = recent.failed || newest.failed;
  if (failed) {
    const { step, error } = failed;
    return (
      <>
        <TitleRow title="Query Failed" />
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but could not {step}.
        </p>
        <div className="setup">
          <p><strong>{error.message}</strong>{error.code ? ` (${error.code})` : ""}</p>
          {schemaHint(error) ? <p>{schemaHint(error)}</p> : null}
        </div>
      </>
    );
  }

  const rows = sourceRows(feeds, countBySource(recent.rows), newest.newest);
  return (
    <>
      <TitleRow title="Sources" note="Every feed we read. A feed with no new story lately is marked quiet. Read-only." />
      <p className="sub">
        Every feed in <code>data/feeds.json</code>. A feed with no story added in the last {QUIET_HOURS} hours is
        marked quiet. Read-only: nothing in this list changes anything.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left" }}>
            <th>Outlet</th><th>Category</th><th>Full copy</th><th>Added in 24h</th><th>Newest story published</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} style={{ borderTop: "1px solid var(--border-light)", verticalAlign: "top", background: r.quiet ? "var(--status-warn-bg)" : "transparent" }}>
              <td style={{ padding: "6px 8px 6px 4px" }}>{r.name}</td>
              <td style={{ padding: "6px 8px" }}>{categoryLabel(r.category)}</td>
              <td style={{ padding: "6px 8px" }}>{r.fullCopyAllowed ? "Allowed" : "Not allowed"}</td>
              <td style={{ padding: "6px 8px" }}>{r.added}</td>
              <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{r.newestPublishedAt ? formatStoryTime(r.newestPublishedAt) : "none yet"}</td>
              <td style={{ padding: "6px 8px", fontWeight: r.quiet ? 700 : 400 }}>{r.quiet ? QUIET_MESSAGE : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
