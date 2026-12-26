/** Admin Players (PP-62): the people who registered to play. Admins only; block, unblock or remove a player. Staff never show here. */
import { adminGate } from "../gate";
import { PlayerButtons } from "./PlayerForms";
import { buildPlayers } from "@/lib/adminPlayers";
import { parseAdminEmails } from "@/lib/staffRole";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "name", label: "Name", long: true },
  { key: "email", label: "Email", long: true },
  { key: "joined", label: "Joined", type: "date" },
  { key: "lastSignIn", label: "Last Sign-In", type: "date" },
  { key: "actions", label: "Actions", sortable: false },
];

const when = (v) => (v ? new Date(v).toLocaleDateString("en-US", { timeZone: "America/Denver", dateStyle: "medium" }) : "never");

async function allProfiles(supabase) {
  const list = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("profiles").select("id, display_name, created_at").order("id").range(from, from + 999);
    if (error) return { error };
    list.push(...data);
    if (data.length < 1000) return { data: list };
  }
}

async function allAccounts(supabase) {
  const list = [];
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    list.push(...data.users);
    if (data.users.length < 200) return list;
  }
  throw new Error("there are more than 40,000 accounts, so the list would be incomplete");
}

export default async function AdminPlayers({ searchParams }) {
  const { refused, supabase } = await adminGate({ page: "players" });
  if (refused) return refused;
  const q = String((await searchParams)?.q || "").slice(0, 100);
  const [profiles, staff] = await Promise.all([
    allProfiles(supabase),
    supabase.from("staff").select("user_id"),
  ]);
  if (profiles.error) return <><TitleRow title="Players" /><p role="alert"><strong>Could not read the players: {profiles.error.message}</strong></p></>;
  if (staff.error) return <><TitleRow title="Players" /><p role="alert"><strong>Could not read the staff list: {staff.error.message}</strong></p></>;
  let accounts;
  try {
    accounts = await allAccounts(supabase);
  } catch (e) {
    return <><TitleRow title="Players" /><p role="alert"><strong>Could not read the accounts: {e.message}</strong></p></>;
  }
  const rows = buildPlayers({
    accounts,
    profiles: profiles.data || [],
    staffIds: new Set((staff.data || []).map((s) => s.user_id)),
    adminEmails: parseAdminEmails(process.env.STAFF_ADMIN_EMAILS),
    query: q,
  });
  return (
    <>
      <TitleRow title="Players" note="People who registered to play. Staff are managed on the Users page." />
      <p className="sub">Blocking stops a player signing in; removing deletes their account for good.</p>
      <form method="get" className="table-tools">
        <label className="field-inline"><span>Search Players</span><input type="search" name="q" defaultValue={q} placeholder="Name or email" className="w-short" /></label>
        <button type="submit" className="btn">Search</button>
        {q && <a href="/admin/players" className="btn">Clear</a>}
      </form>
      {rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((r) => ({
            id: r.id,
            values: { name: r.name, email: r.email, joined: r.joined ? Date.parse(r.joined) : null, lastSignIn: r.lastSignIn ? Date.parse(r.lastSignIn) : null },
            cells: {
              name: `${r.name}${r.blocked ? " (blocked)" : ""}`,
              email: r.email,
              joined: when(r.joined),
              lastSignIn: when(r.lastSignIn),
              actions: <PlayerButtons userId={r.id} blocked={r.blocked} who={r.email || r.name} />,
            },
          }))}
        />
      )}
      {!rows.length && <p className="sub">{q ? "No players match that search." : "No one has registered to play yet."}</p>}
    </>
  );
}
