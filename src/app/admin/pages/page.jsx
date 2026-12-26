/** Admin Pages (PP-44, built in PP-49): every page the page builder has, and a form to make a new one. Sign-in is checked in src/proxy.js and ../gate.jsx. */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import { listPages } from "@/lib/sitePages";
import { adminGate } from "../gate";
import NewPageForm from "./NewPageForm";

export const dynamic = "force-dynamic";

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
        <div className="admin-table-scroll"><table style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr><th align="left">Title</th><th align="left">Address</th><th align="left">Status</th><th align="left">Last Changed</th></tr>
          </thead>
          <tbody>
            {res.rows.map((p) => (
              <tr key={p.id}>
                <td style={{ padding: "4px 16px 4px 0" }}><Link href={`/admin/pages/${p.id}`}>{p.title}</Link></td>
                <td style={{ padding: "4px 16px 4px 0" }}><code>/{p.slug}</code></td>
                <td style={{ padding: "4px 16px 4px 0" }}>{p.status === "published" ? "Published" : "Draft"}</td>
                <td style={{ padding: "4px 16px 4px 0" }}>{formatStoryTime(p.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  );
}
