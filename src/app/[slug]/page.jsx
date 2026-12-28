/**
 * PressPlay Today — a page built in /admin/pages (PP-49), at its own address.
 *
 * Reads with the PUBLIC key, so the database itself returns only published
 * pages; a draft, missing or unknown address shows "Page not found". The
 * site's real pages (src/app/<folder>) always win over this catch-all, and
 * their names cannot be used as a slug (src/lib/sitePages.js).
 */
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import PageBlocks from "@/components/PageBlocks";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getPublishedPage, resolveBlocks, withoutEndedSponsors } from "@/lib/sitePages";

export const dynamic = "force-dynamic"; // drawn fresh on every visit (PP-102), so a Sponsor Message starts and ends on its dates; a saved copy could be days old

function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function load(slug) {
  const supabase = publicClient();
  if (!supabase) return null;
  const res = await getPublishedPage(supabase, slug);
  if (res.error) {
    // Any unknown address lands here, so a read failure (say, the table not made yet) must show "Page not found", never a server error.
    console.error(`The page "${slug}" could not be read: ${res.error}`);
    return null;
  }
  return res.page || null;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const page = await load(slug).catch(() => null);
  return page ? { title: `${page.title} — PressPlay Today` } : { title: "Page not found — PressPlay Today" };
}

export default async function BuiltPage({ params }) {
  const { slug } = await params;
  const page = await load(slug).catch((e) => { console.error(e); return null; });
  if (!page) notFound();
  // Live content (a game card's game, the newest stories) is read on the server; a failed read leaves that block out.
  // A Sponsor Message outside its dates is left out here, whether or not the server key is set; the page is drawn fresh on every visit, so this check always uses today's Mountain date.
  const live = withoutEndedSponsors(page.blocks);
  const admin = supabaseAdmin();
  const blocks = admin ? await resolveBlocks(admin, live).catch((e) => { console.error(e); return []; }) : live.filter((b) => b?.type !== "game" && b?.type !== "headlines");
  return (
    <main className="wrap">
      <h1>{page.title}</h1>
      <PageBlocks blocks={blocks} pageSlug={page.slug} />
    </main>
  );
}
