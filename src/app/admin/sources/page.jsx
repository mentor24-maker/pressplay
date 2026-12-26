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
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const PAGE = 1000;

const COLUMNS = [
  { key: "outlet", label: "Outlet", long: true },
  { key: "category", label: "Category" },
  { key: "fullCopy", label: "Full Copy" },
  { key: "added", label: "Added in 24h", type: "number" },
  { key: "newest", label: "Newest Story Published", type: "date" },
  { key: "status", label: "Status", long: true },
];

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
      <TitleRow title="Sources" note={`A feed with no story added in the last ${QUIET_HOURS} hours is marked quiet, and nothing here changes anything.`} />
      <AdminTable
        columns={COLUMNS}
        rows={rows.map((r) => ({
          id: r.name,
          quiet: r.quiet,
          values: {
            outlet: r.name,
            category: categoryLabel(r.category),
            fullCopy: r.fullCopyAllowed ? "Allowed" : "Not allowed",
            added: r.added,
            newest: r.newestPublishedAt ? Date.parse(r.newestPublishedAt) : null,
            status: r.quiet ? QUIET_MESSAGE : "OK", // a real value, so the second press of Status puts the healthy feeds first
          },
          cells: {
            outlet: r.name,
            category: categoryLabel(r.category),
            fullCopy: r.fullCopyAllowed ? "Allowed" : "Not allowed",
            added: r.added,
            newest: r.newestPublishedAt ? formatStoryTime(r.newestPublishedAt) : "none yet",
            status: r.quiet ? <strong>{QUIET_MESSAGE}</strong> : "",
          },
        }))}
        initialSort={{ key: "outlet", dir: "asc" }}
      />
    </>
  );
}
