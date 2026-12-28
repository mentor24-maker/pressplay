/** Preview of a page as the public would see it (PP-51), draft or published, through the same renderer. Sign-in is checked in src/proxy.js and ../../../gate.jsx. */
import { Trail } from "../../../TitleRow";
import TitleRow from "../../../TitleRow";
import PageBlocks from "@/components/PageBlocks";
import { getPage, resolveBlocks } from "@/lib/sitePages";
import { adminGate } from "../../../gate";

export const dynamic = "force-dynamic";

export default async function PagePreview({ params }) {
  const { refused, supabase } = await adminGate({ page: "pages", what: "see the pages" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getPage(supabase, id);
  const trail = (name) => <Trail trail={[["Pages", "/admin/pages"], [name, `/admin/pages/${id}`], ["Preview"]]} />;
  const back = <><TitleRow title="Preview" trail={[["Pages", "/admin/pages"], ["Page", `/admin/pages/${id}`], ["Preview"]]} /></>;
  if (res.error) return <>{back}<p><strong>Could not read the page:</strong> {res.error}</p></>;
  if (res.missing) return <TitleRow title="No Such Page" trail={[["Pages", "/admin/pages"], ["No Such Page"]]} />;
  const p = res.page;
  const blocks = await resolveBlocks(supabase, p.blocks);
  return (
    <>
      {trail(p.title)}
      <p role="status"><strong>{p.status === "published" ? <>Preview: published at /{p.slug}</> : "Preview: draft, not public yet"}</strong></p>
      <hr />
      <div className="public-look">
        <main className="wrap">
          <h1>{p.title}</h1>
          <PageBlocks blocks={blocks} countClicks={false} pageSlug={p.slug} canSend={false} staffPreview />
        </main>
      </div>
    </>
  );
}
