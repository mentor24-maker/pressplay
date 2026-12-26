/** Admin Users (PP-47): admins list staff, invite by email, change a role, remove access. Admins only (PP-46's role check). */
import { adminGate } from "../gate";
import { InviteForm, RoleForm, RemoveForm } from "./UserForms";
import { currentUser } from "@/lib/supabaseServer";
import { staffState } from "@/lib/staffUsers";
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

/** Every Auth account, by id (the list is small: staff only plus readers, at most a few pages). */
async function accountsById(supabase) {
  const map = new Map();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    for (const u of data.users) map.set(u.id, u);
    if (data.users.length < 200) break;
  }
  return map;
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
  // The removed person's email comes from the server's own list, by id; nothing in the address is shown as words.
  const who = uid ? accounts.get(uid)?.email || "" : "";
  return (
    <>
      <TitleRow title="Users" note="Staff who can use the admin. A person joins only when an admin invites them here." />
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
      <h2>Invite Someone</h2>
      <InviteForm />
    </>
  );
}
