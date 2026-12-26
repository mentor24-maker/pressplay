/**
 * PressPlay Today — admin Stories (PP-21, moved here by PP-44).
 *
 * Lists the highest-scoring stories published in the last 48 hours, each
 * with how many distinct outlets cover its event. Each row has a Hide / Unhide
 * button (PP-56, ./actions.js) that takes the story off the public site
 * without deleting it. The sign-in check runs before this page, in
 * src/proxy.js, and again here (./gate.jsx), so the list stays shut even if
 * the proxy ever stops covering a path. Reads `stories` and `story_events`.
 */
import { GUID_BATCH } from "@/lib/batches";
import { outletCounts, readInPages } from "@/lib/adminStories";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";
import StoryButtons from "./StoryButtons";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const WINDOW_HOURS = 48;
const LIMIT = 50;

const COLUMNS = [
  { key: "headline", label: "Headline", long: true },
  { key: "source", label: "Source" },
  { key: "published", label: "Published", type: "date" },
  { key: "category", label: "Category" },
  { key: "score", label: "Score", type: "number" },
  { key: "outlets", label: "Outlets on Its Event", type: "number" },
  { key: "status", label: "Public Site" },
  { key: "actions", label: "Actions", sortable: false },
];

/** Run one `.in()` lookup in batches, every page of each; returns { rows } or { failed: {step, error} }. */
async function inBatches(step, values, query) {
  const res = await readInPages(values, query, { batch: GUID_BATCH });
  return res.error ? { failed: { step, error: res.error } } : { rows: res.rows };
}

async function readTopStories(supabase, since) {
  const top = await supabase
    .from("stories")
    .select("guid,title,url,source,category,attention,published_at,hidden_at")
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

export default async function AdminStories() {
  const { refused, supabase } = await adminGate({ page: "stories", what: "see the stories" });
  if (refused) return refused;
  const host = supabaseHost();

  const since = new Date(Date.now() - WINDOW_HOURS * 3600 * 1000).toISOString();
  const res = await readTopStories(supabase, since);

  if (res.failed) {
    const { step, error } = res.failed;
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

  const { stories, counts } = res;
  return (
    <>
      <TitleRow title="Stories" note={`The top ${LIMIT} stories of the last ${WINDOW_HOURS} hours, highest score first.`} />
      <p className="sub">Hide takes a story off the public site and out of new games without deleting it; Unhide puts it back.</p>
      {stories.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={stories.map((s) => ({
            id: s.guid,
            values: {
              headline: s.title,
              source: s.source,
              published: Date.parse(s.published_at),
              category: categoryLabel(s.category),
              score: s.attention,
              outlets: counts.get(s.guid) ?? 1,
              status: s.hidden_at ? "Hidden" : "Public",
            },
            cells: {
              headline: <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>,
              source: s.source,
              published: formatStoryTime(s.published_at),
              category: categoryLabel(s.category),
              score: s.attention,
              outlets: counts.get(s.guid) ?? 1,
              status: s.hidden_at ? <strong>Hidden</strong> : "Public",
              actions: <StoryButtons guid={s.guid} hidden={!!s.hidden_at} title={s.title} />,
            },
          }))}
          initialSort={{ key: "score", dir: "desc" }}
          search="Stories"
          searchScope={`Searches the ${stories.length} stories listed here, not every story stored.`}
        />
      )}
      {!stories.length && (
        <p>
          No stories published in the last {WINDOW_HOURS} hours on <code>{host}</code>. (The query
          itself succeeded, so the connection is fine.)
        </p>
      )}
    </>
  );
}
