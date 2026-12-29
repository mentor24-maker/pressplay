/**
 * PressPlay Today — where a player's points came from (PP-129).
 *
 * The total split by rule and by game, then every award by day (a correction is a minus, with its reason). Reads on the
 * server for the signed-in player only and takes no address or form input. Never cached.
 */
import Link from "next/link";
import { loadPoints, AWARDS_SHOWN } from "@/lib/playerProgress";
import RetryButton from "../RetryButton";
import { playerSession } from "../playerSession";

export const dynamic = "force-dynamic";

const num = (n) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("en-US");
const signed = (n) => (n > 0 ? "+" : "") + num(n);
const noun = (n) => (Math.abs(n) === 1 ? "point" : "points");

function Shell({ children }) {
  return (
    <main className="wrap dash">
      <p className="dash-note"><Link href="/dashboard">← My dashboard</Link></p>
      <h1>My points</h1>
      {children}
    </main>
  );
}

export default async function PointsPage() {
  const who = await playerSession("/dashboard/points");
  if (who.trouble) return <Shell><div className="dash-card" role="alert"><p><strong>{who.trouble}</strong></p><RetryButton /></div></Shell>;

  const result = await loadPoints(who.admin, who.playerId);
  if (result.error) {
    console.error(`The points page could not be read: ${result.error}`);
    return <Shell><div className="dash-card" role="alert"><p><strong>We could not read your points.</strong></p><p>Nothing is lost. Your points are safe; this page just could not read them.</p><RetryButton /></div></Shell>;
  }
  if (result.noProfile) {
    return <Shell><div className="dash-card"><p>This account does not have a player profile, so there are no points to show. Staff accounts do not play for points.</p></div></Shell>;
  }

  const p = result.points;
  if (p.count === 0) {
    return <Shell><p className="sub">Every point you are given is listed here.</p><div className="dash-card"><p>You have no points yet. <Link href="/daily-news-quiz">Play a round</Link> and each point will show here with the reason it was given.</p></div></Shell>;
  }
  return (
    <Shell>
      <p className="sub">Every point you have been given, and why. <Link href="/how-points-work">How points work</Link></p>
      <section className="dash-card" aria-labelledby="pts-total">
        <h2 id="pts-total">Total</h2>
        <p className="dash-big">{num(p.total)}</p>
        <p className="dash-note">The same number as on your dashboard.</p>
      </section>

      <div className="dash-grid">
        <section className="dash-card" aria-labelledby="pts-rule">
          <h2 id="pts-rule">By kind of award</h2>
          <ul className="dash-list">
            {p.byRule.map((r) => <li key={r.label}><span>{r.label} <span className="dash-note">× {r.count}</span></span><strong>{num(r.points)}</strong></li>)}
          </ul>
        </section>
        <section className="dash-card" aria-labelledby="pts-game">
          <h2 id="pts-game">By game</h2>
          <ul className="dash-list">
            {p.byGame.map((g) => <li key={g.label}><span>{g.label}</span><strong>{num(g.points)}</strong></li>)}
          </ul>
        </section>
      </div>

      <section className="dash-section" aria-labelledby="pts-days">
        <h2 id="pts-days">Day by day</h2>
        {p.count > p.shown && <p className="dash-note">Showing your newest {AWARDS_SHOWN.toLocaleString("en-US")} awards. The totals above count all {p.count.toLocaleString("en-US")}.</p>}
        {p.days.map((d) => (
          <div key={d.day} className="dash-day">
            <h3>{d.day} <span className="dash-note">· {signed(d.points)} {noun(d.points)}</span></h3>
            <ul className="dash-list">
              {d.awards.map((a) => (
                <li key={a.id}>
                  <span>{a.rule}<br /><span className="dash-note">{a.game}{a.reason ? ` · ${a.reason}` : ""}</span></span>
                  <strong className={a.points < 0 ? "dash-wrong" : undefined}>{signed(a.points)}</strong>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </Shell>
  );
}
