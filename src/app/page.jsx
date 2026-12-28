import Link from "next/link";
import GameCards from "@/components/GameCards";
import StoryLink from "@/components/StoryLink";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";

export const revalidate = 300; // re-render at most every 5 minutes

export default async function Home() {
  const supabase = supabaseAdmin();
  // Safe to display: this is the NEXT_PUBLIC_ url, not a secret. Showing it
  // makes "pointed at the wrong Supabase project" obvious at a glance.
  const host = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "") || "not set";

  if (!supabase) {
    return (
      <main className="wrap">
        <h1>Almost there.</h1>
        <p className="sub">The app is running — connect Supabase to see live stories.</p>
        <div className="setup">
          <ol>
            <li>Create a free project at supabase.com and run <code>supabase/schema.sql</code> in the SQL editor.</li>
            <li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project keys.</li>
            <li>Run <code>npm run ingest</code> to pull your first stories, then refresh this page.</li>
          </ol>
        </div>
      </main>
    );
  }

  const { data: stories, error } = await supabase
    .from("stories")
    .select("id,title,url,source,category,snippet,published_at,attention")
    .is("hidden_at", null)
    .order("attention", { ascending: false })
    .limit(6);

  // A failed query returns data:null, which is indistinguishable from an empty
  // table unless we look at `error`. Say which it is — a silent empty page sent
  // us chasing the ingester when the real fault was upstream.
  if (error) {
    return (
      <main className="wrap">
        <h1>Can&apos;t read the stories table.</h1>
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but the query failed.
        </p>
        <div className="setup">
          <p><strong>{error.message}</strong>{error.code ? ` (${error.code})` : ""}</p>
          <ol>
            <li>Confirm that host is the PressPlay project — not Starcaster or Normie.</li>
            <li>Confirm <code>supabase/schema.sql</code> has been run on it.</li>
            <li>Check <code>SUPABASE_SERVICE_ROLE_KEY</code> for a truncated paste or a trailing comment.</li>
          </ol>
        </div>
      </main>
    );
  }

  const list = stories ?? [];
  return (
    <main>
      <section className="hero wrap">
        <div className="herotext">
          <p className="kicker">Your daily dose of discovery</p>
          <h1 className="herotitle">Don’t just<br />read the news.<br /><span>Press play.</span></h1>
          <p className="herosub">Discover what matters. Test what you know. Make your call. Get closer to your community.</p>
          <div className="herobtns">
            <Link className="pbtn primary" href="#games">Play today’s challenges →</Link>
            <Link className="pbtn" href="#news">Explore the news</Link>
          </div>
          <p className="fineprint">Free quiz practice · Source links · Points for learning</p>
        </div>
        <div className="heropic">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/home/hero.jpg" alt="A coffee, newspaper and colorful quiz cards for a thoughtful morning routine" />
          <span className="herotag">A little curiosity. A daily habit. ▶</span>
        </div>
      </section>

      <div className="wrap">
        <div className="catstrip">
          {["World & local", "Business & technology", "Science & discovery", "Sports & culture", "Know your news"].map((c) => <span key={c}>{c}</span>)}
        </div>
      </div>

      <section className="wrap homesec" id="games">
        <div className="sechead">
          <div>
            <p className="kicker">Ways to play</p>
            <h2>Make curiosity a habit.</h2>
          </div>
          <p className="secnote">Daily knowledge. Future outcomes. Local pride. Start with a reviewed starter edition.</p>
        </div>
        <GameCards />
      </section>

      <section className="wrap homesec" id="news">
        <div className="sechead">
          <div>
            <p className="kicker">A curated window on the world</p>
            <h2>Fresh from the sources.</h2>
          </div>
          <p className="secnote">Brief feed excerpts, clear publication labels, and a direct path to the original reporting.</p>
        </div>
        <div className="newsgrid">
          {list.map((s) => (
            <article className="newscard" key={s.id}>
              <span className="chip">{categoryLabel(s.category)}</span>
              <p className="newsmeta">{s.source}{formatStoryTime(s.published_at) ? ` · ${formatStoryTime(s.published_at)}` : ""}</p>
              <h3>{s.title}</h3>
              {s.snippet && <p className="snippet">{s.snippet}</p>}
              <StoryLink story={s.id} url={s.url}>Read the source ↗</StoryLink>
            </article>
          ))}
        </div>
        {!list.length && (
          <p>
            The <code>stories</code> table on <code>{host}</code> is empty — run{" "}
            <code>npm run ingest</code>. (The query itself succeeded, so the
            connection and schema are fine.)
          </p>
        )}
        <p className="fineprint">Short excerpts are supplied by the source, not independent verification. Read the original reporting.</p>
      </section>
    </main>
  );
}
