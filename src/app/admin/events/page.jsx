/**
 * PressPlay Today — admin Community Events (PP-100).
 *
 * Every event people sent in from /events, Waiting first then the soonest, each
 * with Approve and Decline buttons (./EventButtons.jsx). A decision can be
 * changed later; declining an approved event takes it off the public page. The
 * sign-in check runs before this page, in src/proxy.js, and again here
 * (../gate.jsx). Reads `community_events` (every page of 1,000 rows); a failed
 * read says so, never an empty list. What people typed is shown as plain text.
 */
import { listAll, safeLink, STATUS_LABELS } from "@/lib/communityEvents";
import { formatStoryTime } from "@/lib/storyTime";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";
import EventButtons from "./EventButtons";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "title", label: "Title", long: true },
  { key: "when", label: "When", type: "date" },
  { key: "place", label: "Place", long: true },
  { key: "description", label: "Description", long: true },
  { key: "link", label: "Link", long: true },
  { key: "received", label: "Received", type: "date" },
  { key: "status", label: "Status" },
  { key: "actions", label: "Actions", sortable: false },
];

export default async function AdminEvents() {
  const { refused, supabase } = await adminGate({ page: "events", what: "see the community events" });
  if (refused) return refused;
  const host = supabaseHost();
  const res = await listAll(supabase).catch((e) => ({ error: { message: e?.message || "unknown error" } }));

  if (res.error) {
    return (
      <>
        <TitleRow title="Query Failed" />
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but could not read the community events.
        </p>
        <div className="setup">
          <p><strong>{res.error.message}</strong>{res.error.code ? ` (${res.error.code})` : ""}</p>
          {schemaHint(res.error) ? <p>{schemaHint(res.error)}</p> : null}
        </div>
      </>
    );
  }

  const { rows } = res;
  return (
    <>
      <TitleRow title="Community Events" note="Events people sent in from the Events page, Waiting first, and only Approved ones show there." />
      {rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((e) => {
            const href = safeLink(e.link);
            return {
              id: e.id,
              values: {
                title: e.title,
                when: Date.parse(e.starts_at),
                place: e.place,
                description: e.description,
                link: e.link || "",
                received: Date.parse(e.created_at),
                status: STATUS_LABELS[e.status] || e.status,
              },
              cells: {
                title: e.title,
                when: formatStoryTime(e.starts_at),
                place: e.place,
                description: e.description,
                link: href ? <a href={href} target="_blank" rel="nofollow noopener noreferrer">{href}</a> : "—",
                received: formatStoryTime(e.created_at),
                status: e.status === "waiting" ? <strong>Waiting</strong> : STATUS_LABELS[e.status] || e.status,
                actions: <EventButtons id={String(e.id)} status={e.status} title={e.title} />,
              },
            };
          })}
          search="Events"
        />
      )}
      {!rows.length && <p>No events have been sent in yet.</p>}
    </>
  );
}
