/**
 * PressPlay Today — admin Subscribers (PP-101).
 *
 * The newsletter list readers joined through a Newsletter Signup block, newest
 * first: email, when, page and the consent wording each saw, with a Remove
 * button and a Download CSV link (./export/route.js). Admins only: the sign-in
 * check runs before this page, in src/proxy.js, and the admin check again here
 * (../gate.jsx). Reads `newsletter_subscribers` (every page of 1,000 rows); a
 * failed read says so, never an empty list.
 */
import { listSubscribers } from "@/lib/subscribers";
import { formatStoryTime } from "@/lib/storyTime";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";
import { SubscriberButtons } from "./SubscriberButtons";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "email", label: "Email", long: true },
  { key: "signedUp", label: "Signed Up", type: "date" },
  { key: "page", label: "Page", long: true },
  { key: "consent", label: "Consent Wording", long: true },
  { key: "actions", label: "Actions", sortable: false },
];

export default async function AdminSubscribers() {
  const { refused, supabase } = await adminGate({ page: "subscribers", what: "see the subscribers" });
  if (refused) return refused;
  const host = supabaseHost();
  const res = await listSubscribers(supabase).catch((e) => ({ error: { message: e?.message || "unknown error" } }));

  if (res.error) {
    return (
      <>
        <TitleRow title="Query Failed" />
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but could not read the subscribers.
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
      <TitleRow title="Subscribers" note="Readers who joined the newsletter list from a Newsletter Signup block, newest first, with no email sent by PressPlay." />
      {rows.length > 0 && <p><a href="/admin/subscribers/export" className="btn" download>Download CSV</a></p>}
      {rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((s) => ({
            id: s.id,
            values: { email: s.email, signedUp: Date.parse(s.created_at), page: s.page, consent: s.consent },
            cells: {
              email: s.email,
              signedUp: formatStoryTime(s.created_at),
              page: s.page,
              consent: s.consent,
              actions: <SubscriberButtons id={s.id} who={s.email} />,
            },
          }))}
          initialSort={{ key: "signedUp", dir: "desc" }}
          search="Subscribers"
        />
      )}
      {!rows.length && <p>Nobody has signed up yet.</p>}
    </>
  );
}
