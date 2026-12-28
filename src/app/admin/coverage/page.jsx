/**
 * PressPlay Today — admin Missed Stories (PP-96).
 *
 * Pick a local outlet (?outlet=Denverite) and see the news events other local
 * outlets ran in the last 48 hours that the picked outlet has no story on.
 * Read-only: reads `stories` and `story_events`, writes nothing. The matching
 * is in src/lib/adminCoverage.js; the sign-in check is ../gate.jsx.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import Form from "next/form";
import { GUID_BATCH } from "@/lib/batches";
import { readInPages } from "@/lib/adminStories";
import { WINDOW_HOURS, cleanOutlet, localOutlets, missedEvents } from "@/lib/adminCoverage";
import { formatStoryTime } from "@/lib/storyTime";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "headline", label: "Headline", long: true },
  { key: "outlets", label: "Other Outlets That Ran It", long: true },
  { key: "count", label: "Outlets", type: "number" },
  { key: "first", label: "First Ran", type: "date" },
];

/** Run one `.in()` lookup in batches, every page of each; returns { rows } or { failed: {step, error} }. */
async function inBatches(step, values, query, batch = GUID_BATCH) {
  const res = await readInPages(values, query, { batch });
  return res.error ? { failed: { step, error: res.error } } : { rows: res.rows };
}

async function readCoverage(supabase, outlet, outlets, since) {
  const others = outlets.filter((o) => o !== outlet);

  // Every story the other local outlets published in the window, hidden ones too.
  const recent = await inBatches("read the other local outlets' stories", others, (names) =>
    supabase.from("stories").select("guid,title,url,source,published_at").in("source", names).gte("published_at", since).order("guid"));
  if (recent.failed) return recent;

  // The picked outlet's stories in the window: a quiet feed shows here, and so do its stories with no event yet.
  const own = await inBatches(`read ${outlet}'s recent stories`, [outlet], (names) =>
    supabase.from("stories").select("guid").in("source", names).gte("published_at", since).order("guid"));
  if (own.failed) return own;

  // Event of each recent story.
  const links = await inBatches("read the events of those stories", [...recent.rows, ...own.rows].map((s) => s.guid), (guids) =>
    supabase.from("story_events").select("story_guid,event_key").in("story_guid", guids).order("story_guid"));
  if (links.failed) return links;
  const linked = new Set(links.rows.map((l) => l.story_guid));
  const ownGuids = new Set(own.rows.map((o) => o.guid));
  const keys = [...new Set(links.rows.filter((l) => !ownGuids.has(l.story_guid)).map((l) => l.event_key))];

  // Every story on those events, of any age: the picked outlet's decide what it covered, the others' build the rows.
  const members = await inBatches("read every story on those events", keys, (batch) =>
    supabase.from("story_events").select("story_guid,event_key").in("event_key", batch).order("story_guid"));
  if (members.failed) return members;
  const onEvents = await inBatches("read the stories on those events", [...new Set(members.rows.map((m) => m.story_guid))], (guids) =>
    supabase.from("stories").select("guid,title,url,source,published_at").in("source", outlets).in("guid", guids).order("guid"));
  if (onEvents.failed) return onEvents;

  const eventOf = new Map(members.rows.map((m) => [m.story_guid, m.event_key]));
  const covered = new Set(onEvents.rows.filter((s) => s.source === outlet).map((s) => eventOf.get(s.guid)));
  const stories = new Map();
  for (const s of [...recent.rows, ...onEvents.rows]) if (s.source !== outlet) stories.set(s.guid, s);

  return {
    stories: [...stories.values()],
    links: [...links.rows, ...members.rows],
    covered,
    ownRecent: own.rows.length,
    ownUnmatched: own.rows.filter((s) => !linked.has(s.guid)).length,
  };
}

function Picker({ outlets, outlet }) {
  return (
    <Form action="/admin/coverage" className="table-tools">
      <label className="field-inline">
        <span>Outlet</span>
        <select name="outlet" key={outlet || ""} defaultValue={outlet || ""}>
          <option value="">Choose an Outlet</option>
          {outlets.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </label>
      <button type="submit" className="btn">Show</button>
      {outlet && <Link href="/admin/coverage" className="btn">Clear</Link>}
    </Form>
  );
}

export default async function AdminCoverage({ searchParams }) {
  const { refused, supabase } = await adminGate({ page: "coverage", what: "see the missed stories" });
  if (refused) return refused;
  const host = supabaseHost();
  const { feeds } = JSON.parse(readFileSync(path.join(process.cwd(), "data", "feeds.json"), "utf8"));
  const outlets = localOutlets(feeds);
  const asked = (await searchParams)?.outlet;
  const outlet = cleanOutlet(asked, outlets);
  const askedName = (Array.isArray(asked) ? asked[0] : asked) || "";

  const note = `Events other local outlets ran in the last ${WINDOW_HOURS} hours that the outlet you choose did not.`;
  if (!outlet) {
    return (
      <>
        <TitleRow title="Missed Stories" note={note} />
        <Picker outlets={outlets} outlet={null} />
        {askedName
          ? <p role="alert">&ldquo;{askedName}&rdquo; is not one of the local outlets. Choose one from the list to see which events its competitors covered and it did not.</p>
          : <p>Choose a local outlet to see which events its competitors covered and it did not.</p>}
      </>
    );
  }

  const now = Date.now();
  const since = new Date(now - WINDOW_HOURS * 3600 * 1000).toISOString();
  const res = await readCoverage(supabase, outlet, outlets, since);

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

  const { rows, unmatched, ownUnmatched, compared } = missedEvents({ outlet, outlets, stories: res.stories, links: res.links, covered: res.covered, ownUnmatched: res.ownUnmatched, now });
  return (
    <>
      <TitleRow title="Missed Stories" note={note} />
      <Picker outlets={outlets} outlet={outlet} />
      <p className="sub">
        This only knows what appeared in each outlet&apos;s feed, and it matches stories by their wording, so an event {outlet} covered
        under a very different headline can still show up here.
      </p>
      {res.ownRecent === 0 && (
        <p role="alert">
          <strong>{outlet} has no stored story from the last {WINDOW_HOURS} hours</strong>, so every event below can look missed.
          Check its feed on Sources before trusting this list.
        </p>
      )}
      {unmatched > 0 && (
        <p className="sub">
          {unmatched} recent {unmatched === 1 ? "story from the other outlets has" : "stories from the other outlets have"} no event yet and could not be compared, so {unmatched === 1 ? "it is" : "they are"} left out.
        </p>
      )}
      {ownUnmatched > 0 && (
        <p className="sub">
          {ownUnmatched} recent {ownUnmatched === 1 ? "story from" : "stories from"} {outlet} {ownUnmatched === 1 ? "has" : "have"} no event yet and could not be compared, so an event below may look missed only because of {ownUnmatched === 1 ? "it" : "them"}.
        </p>
      )}
      {rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((r) => ({
            id: r.eventKey,
            values: { headline: r.title, outlets: r.outlets.join(", "), count: r.count, first: Date.parse(r.firstAt) },
            cells: {
              headline: <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>,
              outlets: r.outlets.join(", "),
              count: r.count,
              first: formatStoryTime(r.firstAt),
            },
          }))}
          initialSort={{ key: "count", dir: "desc" }}
        />
      )}
      {!rows.length && compared === 0 && (
        <p>There was nothing to compare: no other local outlet has a stored story with an event in the last {WINDOW_HOURS} hours.</p>
      )}
      {!rows.length && compared > 0 && (
        <p>
          No missed events: every event other local outlets ran in the last {WINDOW_HOURS} hours also has a story from {outlet}.
        </p>
      )}
    </>
  );
}
