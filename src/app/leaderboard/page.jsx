/**
 * PressPlay Today — the leaderboard (PP-131).
 *
 * Registered players only. Anyone else (signed out, or staff) is sent an invitation and NOTHING else: the server reads no
 * names or scores for them, so neither the page nor its source holds any. For a player it shows the top 50 for the period
 * and game in the address, plus their own row when they are lower, or a note when they left the board. Names and scores
 * only: no account ids and no emails. Never cached, never indexed. A failed read shows an error with Retry, never an
 * empty board.
 */
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { parseAdminEmails } from "@/lib/staffRole";
import { PERIODS, GAME_FILTERS, TOP, parsePeriod, parseGame, loadStandings, loadViewer, pointsWord } from "@/lib/leaderboard";
import RetryButton from "../dashboard/RetryButton";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Leaderboard — PressPlay Today",
  robots: { index: false, follow: false },
};

function Shell({ children }) {
  return (
    <main className="wrap dash">
      <h1>Leaderboard</h1>
      {children}
    </main>
  );
}

function Trouble({ children }) {
  return (
    <Shell>
      <div className="dash-card" role="alert">
        <p><strong>{children}</strong></p>
        <p>Nothing is lost. Your points are safe; this page just could not read the board.</p>
        <RetryButton />
      </div>
    </Shell>
  );
}

function Invitation() {
  return (
    <Shell>
      <div className="dash-card dash-welcome">
        <h2>The leaderboard is for registered players.</h2>
        <p>Register to play, earn points and see where you stand this week, this month and over all time. It is free.</p>
        <p><Link className="btn" href="/register">Register to Play</Link> <Link href="/login?next=/leaderboard">Already registered? Sign in</Link></p>
      </div>
    </Shell>
  );
}

const href = (period, kind) => `/leaderboard?period=${period}${kind ? `&game=${kind}` : ""}`;

export default async function LeaderboardPage({ searchParams }) {
  const auth = await supabaseServer();
  const admin = supabaseAdmin();
  if (!auth || !admin) return <Trouble>The leaderboard is not connected to the database right now.</Trouble>;
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return <Trouble>We could not check that you are signed in.</Trouble>;
  const user = error ? null : data?.user ?? null;
  if (!user) return <Invitation />;

  // A player has a profile and no staff role; staff (even with a profile) get the invitation, and nothing is read for them.
  const adminEmails = parseAdminEmails(process.env.STAFF_ADMIN_EMAILS);
  const viewer = await loadViewer(admin, { user, adminEmails });
  if (viewer.error) {
    console.error(`The leaderboard could not check the player: ${viewer.error}`);
    return <Trouble>We could not read the leaderboard.</Trouble>;
  }
  if (!viewer.player) return <Invitation />;

  const query = (await searchParams) ?? {};
  const period = parsePeriod(query.period);
  const kind = parseGame(query.game);
  const board = await loadStandings(admin, { period, kind, playerId: user.id, adminEmails, hidden: viewer.hidden });
  if (board.error) {
    console.error(`The leaderboard could not be read: ${board.error}`);
    return <Trouble>We could not read the leaderboard.</Trouble>;
  }

  const periodLabel = PERIODS.find((p) => p.key === period).label;
  const gameLabel = GAME_FILTERS.find((g) => g.kind === kind).label;
  const onBoard = board.rows.some((r) => r.me) || board.mine;
  return (
    <Shell>
      <p className="sub">Everyone who has chosen to be shown, by the points they earned. A tie goes to whoever got there first. <Link href="/how-points-work">How points work</Link></p>

      <nav className="dash-links" aria-label="Period">
        {PERIODS.map((p) => (p.key === period
          ? <strong key={p.key} aria-current="page">{p.label}</strong>
          : <Link key={p.key} href={href(p.key, kind)}>{p.label}</Link>))}
      </nav>
      <nav className="dash-links" aria-label="Game">
        {GAME_FILTERS.map((g) => (g.kind === kind
          ? <strong key={g.kind || "all"} aria-current="page">{g.label}</strong>
          : <Link key={g.kind || "all"} href={href(period, g.kind)}>{g.label}</Link>))}
      </nav>

      <section className="dash-section" aria-labelledby="lb-title">
        <h2 id="lb-title">{periodLabel} · {gameLabel}</h2>
        {board.hidden && (
          <p className="dash-note">You have {pointsWord(board.hidden.points)} here but you left the leaderboard, so nobody else sees you. <Link href="/dashboard/settings">Rejoin in settings</Link>.</p>
        )}
        {!board.hidden && !onBoard && (
          <p className="dash-note">You have no points here yet, so you are not on this board. <Link href="/daily-news-quiz">Play a round</Link> to get on it.</p>
        )}
        {board.rows.length === 0 ? (
          <p className="dash-note">Nobody has points here yet.</p>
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
        {board.mine && (
          <ol className="dash-list lb-list" start={board.mine.place}>
            <li className="lb-me">
              <span><span className="lb-place">{board.mine.place}.</span> {board.mine.name} (you)</span>
              <strong>{pointsWord(board.mine.points)}</strong>
            </li>
          </ol>
        )}
        <p className="dash-note">The top {TOP} are shown. <Link href="/dashboard/settings">Leave the leaderboard</Link> any time in settings.</p>
      </section>
    </Shell>
  );
}
