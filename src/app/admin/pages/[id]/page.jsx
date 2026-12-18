/** One page's editor (PP-49): title, address, blocks, and Publish / Unpublish. Sign-in is checked in src/proxy.js and ../../gate.jsx; every action checks it again. */
import Link from "next/link";
import { getPage, gameCardOf } from "@/lib/sitePages";
import { listGames } from "@/lib/adminGames";
import { adminGate } from "../../gate";
import PageEditor from "./PageEditor";

export const dynamic = "force-dynamic";

export default async function AdminPage({ params }) {
  const { refused, supabase } = await adminGate({ page: "pages", what: "see the pages" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getPage(supabase, id);
  const back = <p><Link href="/admin/pages">← All pages</Link></p>;
  if (res.error) return <>{back}<p><strong>Could not read the page:</strong> {res.error}</p></>;
  if (res.missing) return <>{back}<h1>No such page.</h1></>;
  const p = res.page;
  const games = await listGames(supabase, { status: "published" });
  if (games.error) return <>{back}<p><strong>Could not read the games:</strong> {games.error}</p></>;
  const gameOptions = games.rows.map((g) => { const c = gameCardOf(g); return { id: g.id, label: `${c.type}: ${c.title} (#${g.id})` }; });
  return (
    <>
      {back}
      <h1>{p.title}</h1>
      <PageEditor page={{ id: p.id, title: p.title, slug: p.slug, status: p.status, blocks: p.blocks, updated_at: p.updated_at }} gameOptions={gameOptions} />
    </>
  );
}
