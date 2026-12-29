/**
 * PressPlay Today — the player dashboard (PP-128).
 *
 * One page for a registered player: points, level, streak, today's games, predictions waiting for a result and the last
 * five answers. It reads on the server for whoever is signed in and takes no address or form input, so one player can
 * never ask for another's numbers. Never cached, never indexed. Signed out goes to sign-in and comes back here.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { loadProgress } from "@/lib/playerProgress";
import { loadStandings, loadViewer, pointsWord, TOP_ON_DASHBOARD } from "@/lib/leaderboard";
import { parseAdminEmails } from "@/lib/staffRole";
import RetryButton from "./RetryButton";

export const dynamic = "force-dynamic";

const RESULT_WORDS = { right: "Right", wrong: "Not this time", waiting: "Waiting for the result", closed: "Closed without a result" };
const STATE_WORDS = { played: "Played", todo: "Not played yet", none: "Nothing to play right now" };
const points = (n) => `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "point" : "points"}`;
const earnedOn = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { timeZone: "America/Denver", month: "long", day: "numeric", year: "numeric" }); };
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;

function Trouble({ children }) {
  return (
    <main className="wrap dash">
      <h1>My dashboard</h1>
      <div className="dash-card" role="alert">
        <p><strong>{children}</strong></p>
        <p>Nothing is lost. Your points are safe; this page just could not read them.</p>
        <RetryButton />
      </div>
    </main>
  );
}

export default async function Dashboard() {
  const auth = await supabaseServer();
  const admin = supabaseAdmin();
  if (!auth || !admin) return <Trouble>The dashboard is not connected to the database right now.</Trouble>;
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return <Trouble>We could not check that you are signed in.</Trouble>;
  const user = error ? null : data?.user ?? null;
  if (!user) redirect("/login?next=/dashboard");

  const result = await loadProgress(admin, user.id);
  if (result.error) {
    console.error(`The dashboard could not be read: ${result.error}`);
    return <Trouble>We could not read your progress.</Trouble>;
  }
  if (result.noProfile) {
    return (
      <main className="wrap dash">
        <h1>My dashboard</h1>
        <div className="dash-card">
          <p>This account does not have a player profile, so there are no points to show. Staff accounts do not play for points.</p>
          <p>To play, <Link href="/register">register as a player</Link> with a different email address.</p>
        </div>
      </main>
    );
  }

  // The top five this week. A failed read here must not take the dashboard down: it shows a short note instead.
  // Staff who also hold a profile read nothing and see no board (viewer.player is false).
  const adminEmails = parseAdminEmails(process.env.STAFF_ADMIN_EMAILS);
  const viewer = await loadViewer(admin, { user, adminEmails });
  const board = viewer.error ? { error: viewer.error }
    : viewer.player ? await loadStandings(admin, { period: "week", playerId: user.id, adminEmails, hidden: viewer.hidden, limit: TOP_ON_DASHBOARD })
    : null;
  if (board?.error) console.error(`The dashboard's leaderboard could not be read: ${board.error}`);

  const p = result.progress;
  const level = p.level;
  const brandNew = !p.hasAnswers && p.total === 0; // nothing to total yet: the welcome says what to do, not a row of zeros
  return (
    <main className="wrap dash">
      <h1>{p.name ? `${p.name}’s dashboard` : "My dashboard"}</h1>
      <p className="sub">Your points, level and streak. Everything here counts from the games you play on this site.</p>

      {brandNew && (
        <section className="dash-card dash-welcome" aria-labelledby="dash-first">
          <h2 id="dash-first">Welcome. Here is where to start.</h2>
          <p>You have not answered anything yet. Play one round and your points, level and streak start here.</p>
          <p><Link className="btn" href="/daily-news-quiz">Play the Daily News Quiz</Link></p>
        </section>
      )}

      {!brandNew && (
      <div className="dash-grid">
        <section className="dash-card" aria-labelledby="dash-points">
          <h2 id="dash-points">Points</h2>
          <p className="dash-big">{p.total.toLocaleString("en-US")}</p>
        </section>

        {level && (
          <section className="dash-card" aria-labelledby="dash-level">
            <h2 id="dash-level">Level</h2>
            <p className="dash-big">{level.level.name}</p>
            <div
              className="dash-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={level.percent}
              aria-label={level.top ? `${level.level.name}, the top level` : `Progress toward ${level.next.name}`}
            >
              <span style={{ width: `${level.percent}%` }} />
            </div>
            <p className="dash-note">
              {level.top
                ? "You have reached the top level."
                : `${points(level.toNext)} to go to reach ${level.next.name} (${level.next.min_points.toLocaleString("en-US")} points).`}
            </p>
          </section>
        )}

        <section className="dash-card" aria-labelledby="dash-streak">
          <h2 id="dash-streak">Streak</h2>
          <p className="dash-big">{days(p.streak.current)}</p>
          <p className="dash-note">Longest so far: {days(p.streak.longest)}. {p.streak.current === 0 ? "Finish a round to start one." : p.streak.playedToday ? "You have played today. Come back tomorrow to keep it going." : "Play today to keep it going."}</p>
        </section>
      </div>
      )}

      <p className="dash-links">
        <Link href="/dashboard/points">Where my points came from</Link>
        <Link href="/dashboard/answers">My answers</Link>
        {board && <Link href="/leaderboard">Leaderboard</Link>}
        <Link href="/dashboard/settings">Settings</Link>
        <Link href="/how-points-work">How points work</Link>
      </p>

      {board && <section className="dash-section" aria-labelledby="dash-board">
        <h2 id="dash-board">Leaderboard: top five this week</h2>
        {board.error ? (
          <p className="dash-note" role="alert">The leaderboard could not be read just now. Reload the page to try again, or <Link href="/leaderboard">open the full leaderboard</Link>.</p>
        ) : (
          <>
            {board.rows.length === 0 ? (
              <p className="dash-note">Nobody has points this week yet. <Link href="/daily-news-quiz">Play a round</Link> to be first.</p>
            ) : (
              <ol className="dash-list lb-list">
                {board.rows.map((r) => (
                  <li key={r.place} className={r.me ? "lb-me" : undefined}>
                    <span><span className="lb-place">{r.place}.</span> {r.name}{r.me ? " (you)" : ""}</span>
                    <strong>{pointsWord(r.points)}</strong>
                  </li>
                ))}
              </ol>
            )}
            {board.mine && <p className="dash-note">You are number {board.mine.place} this week with {pointsWord(board.mine.points)}.</p>}
            {board.hidden && <p className="dash-note">You left the leaderboard, so nobody else sees you. <Link href="/dashboard/settings">Rejoin in settings</Link>.</p>}
            <p className="dash-note"><Link href="/leaderboard">See the full leaderboard</Link></p>
          </>
        )}
      </section>}

      <section className="dash-section" aria-labelledby="dash-badges">
        <h2 id="dash-badges">Badges</h2>
        {p.badges.error ? (
          <p className="dash-note" role="alert">Your badges could not be read just now. Reload the page to try again. Badges you have earned are kept.</p>
        ) : (
          <>
            {p.badges.earned.length === 0 ? (
              <p className="dash-note">No badges yet. Finish a round to earn your first.</p>
            ) : (
              <ul className="badge-grid" aria-label="Badges you have earned">
                {p.badges.earned.map((b) => (
                  <li key={b.key}>
                    {b.picture && <img src={`/badges/${b.picture}.svg`} alt={`${b.name} badge`} width="56" height="56" />}
                    <span><strong>{b.name}</strong><br /><span className="dash-note">{b.description}</span><br /><span className="dash-note">Earned {earnedOn(b.earnedAt)}</span></span>
                  </li>
                ))}
              </ul>
            )}
            {p.badges.toGo.length > 0 && (
              <>
                <h3 className="dash-note" style={{ marginTop: 16 }}>Still to earn</h3>
                <ul className="badge-grid" aria-label="Badges still to earn">
                  {p.badges.toGo.map((b) => (
                    <li key={b.key} className="badge-locked">
                      {b.picture && <img src={`/badges/${b.picture}.svg`} alt={`${b.name} badge, not earned yet`} width="56" height="56" />}
                      <span>
                        <strong>{b.name}</strong><br /><span className="dash-note">{b.description}</span>
                        {b.value !== null && (
                          <>
                            <span className="dash-bar" role="progressbar" aria-valuemin={0} aria-valuemax={b.target} aria-valuenow={b.value} aria-label={`${b.name}: ${b.value} of ${b.target}`}>
                              <span style={{ width: `${Math.round((b.value / b.target) * 100)}%` }} />
                            </span>
                            <span className="dash-note">{b.value.toLocaleString("en-US")} of {b.target.toLocaleString("en-US")}</span>
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>

      <section className="dash-section" aria-labelledby="dash-today">
        <h2 id="dash-today">Today’s games</h2>
        <ul className="dash-list">
          {p.today.map((g) => (
            <li key={g.kind}>
              <span>{g.state === "none" ? g.label : <Link href={g.path}>{g.label}</Link>}</span>
              <span className={`dash-state dash-${g.state}`}>{STATE_WORDS[g.state]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="dash-section" aria-labelledby="dash-waiting">
        <h2 id="dash-waiting">Predictions waiting for a result</h2>
        {p.waiting.length === 0 ? (
          <p className="dash-note">None right now. <Link href="/what-happens-next">Make a prediction</Link> and it will wait here until the result is in.</p>
        ) : (
          <>
            <ul className="dash-list">
              {p.waiting.map((w) => (
                <li key={w.gameId}>
                  <span>{w.question}<br /><span className="dash-note">Your pick: {w.pick}{w.answerDate ? ` · result due ${w.answerDate}` : ""}</span></span>
                </li>
              ))}
            </ul>
            {p.waitingCount > p.waiting.length && <p className="dash-note">And {p.waitingCount - p.waiting.length} more.</p>}
          </>
        )}
      </section>

      <section className="dash-section" aria-labelledby="dash-recent">
        <h2 id="dash-recent">Your last five answers</h2>
        {p.recent.length === 0 ? (
          <p className="dash-note">Nothing yet. Your answers will show here as you play.</p>
        ) : (
          <ul className="dash-list">
            {p.recent.map((r, i) => (
              <li key={i}>
                <span>{r.question}<br /><span className="dash-note">{r.game}{r.choice ? ` · you answered: ${r.choice}` : ""}</span></span>
                {r.result && <span className={`dash-state dash-${r.result}`}>{RESULT_WORDS[r.result]}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
