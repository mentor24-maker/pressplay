/** Admin Pages (PP-44, built in PP-49): every page the page builder has, and a form to make a new one. Sign-in is checked in src/proxy.js and ../gate.jsx. */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import { listPages } from "@/lib/sitePages";
import { adminGate } from "../gate";
import NewPageForm from "./NewPageForm";
import AdminTable from "../AdminTable";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "title", label: "Title", long: true },
  { key: "address", label: "Address", long: true },
  { key: "status", label: "Status" },
  { key: "changed", label: "Last Changed", type: "date" },
];

export default async function AdminPages() {
  const { refused, supabase } = await adminGate({ page: "pages", what: "see the pages" });
  if (refused) return refused;
  const res = await listPages(supabase);
  return (
    <>
      <NewPageForm />
      {res.error && <p><strong>Could not read the pages:</strong> {res.error}</p>}
      {res.rows && res.rows.length === 0 && <p className="sub">No pages yet: this list would hold every page the page builder has made. Make one above.</p>}
      {res.rows && res.rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={res.rows.map((p) => ({
            id: p.id,
            values: { title: p.title, address: `/${p.slug}`, status: p.status === "published" ? "Published" : "Draft", changed: Date.parse(p.updated_at) },
            cells: {
              title: <Link href={`/admin/pages/${p.id}`}>{p.title}</Link>,
              address: <code>/{p.slug}</code>,
              status: p.status === "published" ? "Published" : "Draft",
              changed: formatStoryTime(p.updated_at),
            },
          }))}
          initialSort={{ key: "changed", dir: "desc" }}
          search="Pages"
        />
      )}
    </>
  );
}
