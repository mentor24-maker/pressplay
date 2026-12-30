/** Admin Users (PP-47): admins list staff, invite by email, change a role, remove access. Admins only (PP-46's role check). */
import { adminGate } from "../gate";
import { InviteForm, RoleForm, RemoveForm, RemoveAccountForm } from "./UserForms";
import { currentUser } from "@/lib/supabaseServer";
import { staffState } from "@/lib/staffUsers";
import { buildHiddenAccounts, KIND_LABELS, removalWarning, stateKey } from "@/lib/hiddenAccounts";
import { parseAdminEmails } from "@/lib/staffRole";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";
import { ArrivedMessage } from "../MessageStrip";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "email", label: "Email", long: true },
  { key: "role", label: "Role" },
  { key: "state", label: "State" },
  { key: "added", label: "Added", type: "date" },
  { key: "actions", label: "Actions", sortable: false },
];

/** Every Auth account, by id. Reads every page, and says so rather than return a short list (as the Players page does). */
async function accountsById(supabase) {
  const map = new Map();
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    for (const u of data.users) map.set(u.id, u);
    if (data.users.length < 200) return map;
  }
  throw new Error("there are more than 40,000 accounts, so the list would be incomplete");
}

/** Which of these account ids have saved answers, points or badges (they are deleted with the account). Returns { withData: Set } or { error }. */
async function idsWithPlayData(supabase, ids) {
  const withData = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    for (const table of ["game_answers", "point_events", "player_badges"]) {
      const { data, error } = await supabase.from(table).select("player_id").in("player_id", chunk).limit(1000);
      if (error) return { error: `${table}: ${error.message}` };
      for (const r of data || []) withData.add(r.player_id);
    }
  }
  return { withData };
}

const HIDDEN_COLUMNS = [
  { key: "email", label: "Email", long: true },
  { key: "state", label: "State" },
  { key: "created", label: "Created", type: "date" },
  { key: "lastSignIn", label: "Last Sign-In", type: "date" },
  { key: "actions", label: "Actions", sortable: false },
];

const when = (v) => (v ? new Date(v).toLocaleDateString("en-US", { timeZone: "America/Denver", dateStyle: "medium" }) : "never");

/** Every profile id (the players), paged past Supabase's 1000-row limit. */
async function allProfileIds(supabase) {
  const ids = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("profiles").select("id").order("id").range(from, from + 999);
    if (error) return { error };
    for (const p of data) ids.add(p.id);
    if (data.length < 1000) return { ids };
  }
}

export default async function AdminUsers({ searchParams }) {
  const { refused, supabase } = await adminGate({ page: "users" });
  if (refused) return refused;
  const me = await currentUser();
  const sp = await searchParams;
  const done = sp?.done;
  const uid = typeof sp?.uid === "string" ? sp.uid.slice(0, 80) : "";
  const { data: rows, error } = await supabase.from("staff").select("user_id, role, created_at").order("created_at", { ascending: true });
  if (error) return <><TitleRow title="Users" /><p role="alert"><strong>Could not read the staff list: {error.message}</strong></p></>;
  let accounts;
  try {
    accounts = await accountsById(supabase);
  } catch (e) {
    return <><TitleRow title="Users" /><p role="alert"><strong>Could not read the accounts: {e.message}</strong></p></>;
  }
  // PP-145: accounts on neither this list nor the Players page. If the profiles cannot be read, show no one rather than risk listing players.
  const profiles = await allProfileIds(supabase);
  const hidden = profiles.error
    ? []
    : buildHiddenAccounts({
        accounts: [...accounts.values()],
        profileIds: profiles.ids,
        staffIds: new Set((rows || []).map((r) => r.user_id)),
        adminEmails: parseAdminEmails(process.env.STAFF_ADMIN_EMAILS),
      });
  const playData = hidden.length ? await idsWithPlayData(supabase, hidden.map((h) => h.id)) : { withData: new Set() };
  // The removed person's email comes from the server's own list, by id; nothing in the address is shown as words.
  const who = uid ? accounts.get(uid)?.email || "" : "";
  return (
    <>
      <TitleRow title="Users" note="Staff who can use the admin, added only when an admin invites them here." />
      {done === "removed" && <ArrivedMessage source="user:removed" text={`${who ? `${who}: Access` : "Access"} removed. Their account stays, but every admin page now refuses them.`} />}
      {(rows || []).length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((r) => {
            const account = accounts.get(r.user_id);
            const mine = me?.id === r.user_id;
            const email = account?.email || "(account not found)";
            const state = staffState(account);
            return {
              id: r.user_id,
              values: { email, role: r.role, state, added: Date.parse(r.created_at) },
              cells: {
                email: `${email}${mine ? " (you)" : ""}`,
                role: r.role,
                state,
                added: new Date(r.created_at).toLocaleDateString("en-US", { timeZone: "America/Denver", dateStyle: "medium" }),
                actions: mine
                  ? <span className="sub">You cannot change your own access.</span>
                  : <div className="row-actions"><RoleForm userId={r.user_id} role={r.role} who={account?.email} /> <RemoveForm userId={r.user_id} who={account?.email} /></div>,
              },
            };
          })}
          initialSort={{ key: "added", dir: "asc" }}
          search="Users"
        />
      )}
      {!(rows || []).length && <p className="sub">Nobody has been added to staff yet, so this list is empty. Admins listed in STAFF_ADMIN_EMAILS still get in.</p>}
      <h2>Accounts With No Access</h2>
      <p className="sub">Sign-in accounts that are not staff and have no player profile, such as someone whose staff access was removed. They show on no other page, and their email cannot register until the account is removed here. A State of Invite waiting or Registration not finished means removing the account also ends that. Finished players are never listed.</p>
      {profiles.error && <p role="alert"><strong>Could not read the players, so this list is not shown: {profiles.error.message}</strong></p>}
      {playData.error && <p role="alert"><strong>Could not check saved play data, so this list is not shown: {playData.error}</strong></p>}
      {hidden.length > 0 && !playData.error && (
        <AdminTable
          columns={HIDDEN_COLUMNS}
          rows={hidden.map((h) => {
            const hasData = playData.withData.has(h.id);
            return {
            id: h.id,
            values: { email: h.email, state: KIND_LABELS[h.kind], created: h.created ? Date.parse(h.created) : null, lastSignIn: h.lastSignIn ? Date.parse(h.lastSignIn) : null },
            cells: { email: h.email, state: KIND_LABELS[h.kind], created: when(h.created), lastSignIn: when(h.lastSignIn), actions: <RemoveAccountForm userId={h.id} who={h.email} state={stateKey(h.kind, hasData)} warning={removalWarning(h.kind, hasData)} /> },
          };
          })}
          initialSort={{ key: "created", dir: "asc" }}
        />
      )}
      {!profiles.error && !playData.error && !hidden.length && <p className="sub">No accounts are hidden.</p>}
      <h2>Invite Someone</h2>
      <InviteForm />
    </>
  );
}
