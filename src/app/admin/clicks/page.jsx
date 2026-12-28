/**
 * PressPlay Today — admin Reader Clicks (PP-97).
 *
 * How many readers PressPlay sent to each outlet, and to which stories, in the
 * last 30 days. Read-only: reads `story_clicks`, writes nothing. How a click is
 * counted is in src/lib/storyClicks.js; the sign-in check is ../gate.jsx.
 */
import { REPORT_DAYS } from "@/lib/gameEvents";
import { MAX_CLICKS_PER_DAY, readClicks } from "@/lib/storyClicks";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const OUTLET_COLUMNS = [
  { key: "outlet", label: "Outlet", long: true },
  { key: "clicks", label: "Clicks", type: "number" },
  { key: "stories", label: "Stories Clicked", type: "number" },
];
const STORY_COLUMNS = [
  { key: "headline", label: "Headline", long: true },
  { key: "outlet", label: "Outlet", long: true },
  { key: "clicks", label: "Clicks", type: "number" },
  { key: "last", label: "Last Click", type: "date" },
];

export default async function AdminClicks() {
  const { refused, supabase } = await adminGate({ page: "clicks", what: "see the reader clicks" });
  if (refused) return refused;
  const note = `How many readers PressPlay sent to each outlet in the last ${REPORT_DAYS} days.`;
  const res = await readClicks(supabase);

  if (res.error) {
    const hint = schemaHint({ code: res.code });
    return (
      <>
        <TitleRow title="Query Failed" />
        <p className="sub">
          The app reached Supabase at <code>{supabaseHost()}</code> but could not read the story clicks.
        </p>
        <div className="setup">
          <p><strong>{res.error}</strong>{res.code ? ` (${res.code})` : ""}</p>
          {hint ? <p>{hint}</p> : null}
        </div>
      </>
    );
  }

  const { total, outlets, stories, hitLimit } = res.report;
  return (
    <>
      <TitleRow title="Reader Clicks" note={note} />
      <p className="sub">
        A click is counted when a reader follows a headline from PressPlay to the outlet that wrote it, once per browser, story and day
        (Mountain time). Only two places count: &ldquo;Read the source&rdquo; on the home page and the headlines in a Latest Headlines
        block on a published page. Games, Today&apos;s Five, buttons and the admin screens do not. Readers are never identified, and a
        browser that asks not to be tracked is left out.
      </p>
      {hitLimit && (
        <p role="alert">
          <strong>At least one day reached the limit of {MAX_CLICKS_PER_DAY.toLocaleString("en-US")} clicks</strong>, so the true numbers are higher than shown.
        </p>
      )}
      <p><strong>{total.toLocaleString("en-US")}</strong> {total === 1 ? "click" : "clicks"} in the last {REPORT_DAYS} days.</p>
      {total === 0 ? (
        <p>No clicks have been counted yet.</p>
      ) : (
        <>
          <h2>By Outlet</h2>
          <AdminTable
            columns={OUTLET_COLUMNS}
            rows={outlets.map((o) => ({ id: o.outlet, values: { outlet: o.outlet, clicks: o.clicks, stories: o.stories }, cells: { outlet: o.outlet, clicks: o.clicks, stories: o.stories } }))}
            initialSort={{ key: "clicks", dir: "desc" }}
          />
          <h2>By Story</h2>
          <AdminTable
            columns={STORY_COLUMNS}
            search="Stories"
            rows={stories.map((s) => ({
              id: s.guid,
              values: { headline: s.headline, outlet: s.outlet, clicks: s.clicks, last: Date.parse(`${s.last}T00:00:00Z`) },
              cells: { headline: s.headline, outlet: s.outlet, clicks: s.clicks, last: s.last },
            }))}
            initialSort={{ key: "clicks", dir: "desc" }}
          />
        </>
      )}
    </>
  );
}
