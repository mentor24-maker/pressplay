/** One page's editor (PP-49): title, address, blocks, and Publish / Unpublish. Sign-in is checked in src/proxy.js and ../../gate.jsx; every action checks it again. */
import { getPage, gameCardOf } from "@/lib/sitePages";
import { listGames } from "@/lib/adminGames";
import { FIRST_NEWSROOM } from "@/lib/newsrooms";
import { adminGate } from "../../gate";
import PageEditor from "./PageEditor";
import TitleRow from "../../TitleRow";

export const dynamic = "force-dynamic";

export default async function AdminPage({ params }) {
  const { refused, supabase } = await adminGate({ page: "pages", what: "see the pages" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getPage(supabase, id);
  const back = <TitleRow title="Page" trail={[["Pages", "/admin/pages"], ["Page"]]} />;
  if (res.error) return <>{back}<p><strong>Could not read the page:</strong> {res.error}</p></>;
  if (res.missing) return <><TitleRow title="No Such Page" trail={[["Pages", "/admin/pages"], ["No Such Page"]]} /></>;
  const p = res.page;
  // Pages are shared, and the public site shows only the first newsroom's games, so the picker lists those, on purpose (PP-136).
  const games = await listGames(supabase, { status: "published", newsroomId: FIRST_NEWSROOM });
  if (games.error) return <>{back}<p><strong>Could not read the games:</strong> {games.error}</p></>;
  const gameOptions = games.rows.map((g) => { const c = gameCardOf(g); return { id: g.id, label: `${c.type}: ${c.title} (#${g.id})` }; });
  return (
    <>
      <TitleRow title={p.title} trail={[["Pages", "/admin/pages"], [p.title]]} />
      <PageEditor page={{ id: p.id, title: p.title, slug: p.slug, status: p.status, blocks: p.blocks, updated_at: p.updated_at }} gameOptions={gameOptions} />
    </>
  );
}
