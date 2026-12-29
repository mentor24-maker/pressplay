/**
 * PressPlay Today — How Points Work (PP-129). Open to everyone.
 *
 * What each way of earning is worth right now and the level ladder, read from the database (`game_rules`, `game_levels`),
 * so a change shows here with no code change. When the rules cannot be read it says so; it never falls back to numbers
 * written in the code. A switched-off rule is not listed.
 */
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadRuleSheet } from "@/lib/playerProgress";

export const revalidate = 300; // re-render at most every 5 minutes, like the game pages
export const metadata = { title: "How Points Work — PressPlay Today" };

const pts = (n) => `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "point" : "points"}`;

export default async function HowPointsWork() {
  const admin = supabaseAdmin();
  const sheet = admin ? await loadRuleSheet(admin) : { error: "not connected" };
  if (sheet.error) console.error(`How Points Work could not read the rules: ${sheet.error}`);

  return (
    <main className="wrap dash">
      <h1>How points work</h1>
      <p className="sub">Play the games, earn points, climb the levels.</p>

      <section className="dash-section" aria-labelledby="hpw-earn">
        <h2 id="hpw-earn">Ways to earn points</h2>
        {sheet.error ? (
          <div className="dash-card" role="alert"><p><strong>We cannot show what each award is worth right now.</strong> Please try again in a few minutes.</p></div>
        ) : sheet.rules.length === 0 ? (
          <p className="dash-note">No points are being given out right now.</p>
        ) : (
          <ul className="dash-list">
            {sheet.rules.map((r) => (
              <li key={r.key}><span>{r.label}{r.text && <><br /><span className="dash-note">{r.text}</span></>}</span><strong>{pts(r.points)}</strong></li>
            ))}
          </ul>
        )}
      </section>

      <section className="dash-section" aria-labelledby="hpw-levels">
        <h2 id="hpw-levels">Levels</h2>
        {sheet.error || sheet.levelsError ? (
          <div className="dash-card" role="alert"><p><strong>We cannot show the levels right now.</strong> Please try again in a few minutes.</p></div>
        ) : (
          <ol className="dash-list">
            {sheet.levels.map((l) => <li key={l.id}><span>{l.name}</span><span className="dash-note">from {pts(l.min_points)}</span></li>)}
          </ol>
        )}
        <p className="dash-note">A level you reach is yours to keep, even if points are later corrected.</p>
      </section>

      <section className="dash-section" aria-labelledby="hpw-rules">
        <h2 id="hpw-rules">The fine print</h2>
        <ul>
          <li>Your <strong>first answer</strong> to a question is the one that counts. You cannot change it, and answering again earns nothing more.</li>
          <li>In the quizzes and Fact, Fiction, or Satire, only the <strong>current round</strong> pays: the newest round of each game, and an older one for a day after a newer one appears. A What Happens Next? pick pays when its result comes in, however many newer questions there are.</li>
          <li>A change to what an award is worth applies to awards from then on. Points you already have stay as they were given.</li>
          <li>If we made a mistake, a correction shows as its own line on <Link href="/dashboard/points">your points page</Link>, with the reason.</li>
          <li><strong>Points have no cash value and win no prizes.</strong> They are a way to keep score and have fun.</li>
        </ul>
        <p>Players can see their own points on <Link href="/dashboard">their dashboard</Link>. <Link href="/register">Register</Link> to start counting.</p>
      </section>
    </main>
  );
}
