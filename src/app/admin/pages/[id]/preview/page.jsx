/** Preview of a page as the public would see it (PP-51), draft or published, through the same renderer. Sign-in is checked in src/proxy.js and ../../../gate.jsx. */
import Link from "next/link";
import PageBlocks from "@/components/PageBlocks";
import { getPage, resolveBlocks } from "@/lib/sitePages";
import { adminGate } from "../../../gate";

export const dynamic = "force-dynamic";

export default async function PagePreview({ params }) {
  const { refused, supabase } = await adminGate({ page: "pages", what: "see the pages" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getPage(supabase, id);
  const back = <p><Link href={`/admin/pages/${id}`}>← Back to the editor</Link></p>;
  if (res.error) return <>{back}<p><strong>Could not read the page:</strong> {res.error}</p></>;
  if (res.missing) return <>{back}<h1>No such page.</h1></>;
  const p = res.page;
  const blocks = await resolveBlocks(supabase, p.blocks);
  return (
    <>
      {back}
      <p role="status"><strong>{p.status === "published" ? <>Preview: published at /{p.slug}</> : "Preview: draft, not public yet"}</strong></p>
      <hr />
      <main className="wrap">
        <h1>{p.title}</h1>
        <PageBlocks blocks={blocks} />
      </main>
    </>
  );
}
