/**
 * PressPlay Today — Player Help (PP-148). Open to everyone, no sign-in.
 *
 * One page of plain-language help for players, opened from the "?" icon at the upper right of the header. The games
 * are listed from `src/lib/games.js`, so a new or renamed game cannot leave this page out of date. It types no award value
 * and no level threshold: those change in the admin, so it links to /how-points-work for them.
 */
import Link from "next/link";
import { GAMES } from "@/lib/games";

export const metadata = { title: "Player Help — PressPlay Today" };

const TOPICS = [
  { id: "getting-started", label: "Getting started" },
  { id: "games", label: "The games" },
  { id: "account", label: "Your account" },
  { id: "points", label: "Points, levels, streaks and badges" },
  { id: "dashboard", label: "Your dashboard" },
  { id: "leaderboard", label: "The leaderboard" },
  { id: "events", label: "Community events" },
  { id: "questions", label: "Common questions" },
];

export default function PlayerHelp() {
  return (
    <main className="wrap dash help">
      <h1>Player Help</h1>
      <p className="sub">Short answers about how PressPlay Today works. Pick a topic.</p>
      <p className="help-staff">Newspaper staff who use the admin? Open the <Link href="/help/publishers">Publisher Manual</Link>. Admins: open the <Link href="/help/admin">Admin Manual</Link>.</p>

      <nav aria-label="Help topics">
        <ol className="help-topics">
          {TOPICS.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>)}
        </ol>
      </nav>

      <section className="dash-section" id="getting-started" aria-labelledby="help-getting-started">
        <h2 id="help-getting-started">Getting started</h2>
        <p>PressPlay Today turns the day&rsquo;s news into short games. You read a little, make your call, and learn something new.</p>
        <p>To play your first game, open <Link href="/daily-news-quiz">the Daily News Quiz</Link> and answer the questions. You do not need an account to play.</p>
        <p>Make a free account to keep your points, levels, streaks and badges, and to see how everyone else answered. You can <Link href="/register">register</Link> at any time, even after you have started playing.</p>
      </section>

      <section className="dash-section" id="games" aria-labelledby="help-games">
        <h2 id="help-games">The games</h2>
        <p>Here are the games you can play. Open <Link href="/games">the Games page</Link> to see them all.</p>
        <ul className="help-games">
          {GAMES.map((g) => (
            <li key={g.slug}>
              <strong>{g.title}</strong>
              <br />{g.how}
              <br />
              {g.href ? <Link href={g.href}>Play {g.title}</Link> : <span>Coming soon</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="dash-section" id="account" aria-labelledby="help-account">
        <h2 id="help-account">Your account</h2>
        <p>The links below are in the top right corner of the page. On a phone, open the menu first.</p>
        <ul>
          <li><strong>Register.</strong> Choose <Link href="/register">Register to Play</Link> in the top right corner. Give a display name, your email and a password of 8 characters or more, then type the password again. It is free, and you are signed in right away.</li>
          <li><strong>Sign in.</strong> Go to <Link href="/login">the sign-in page</Link>. If you have signed in on this browser before, the button in the top right corner says Login and takes you there.</li>
          <li><strong>Sign out.</strong> Choose Sign out in the top right corner.</li>
          <li><strong>Lost password.</strong> On the sign-in page, choose Lost Password?. Type your email and choose Send Reset Link. Open the email we send you, follow its link, and choose a new password.</li>
        </ul>
      </section>

      <section className="dash-section" id="points" aria-labelledby="help-points">
        <h2 id="help-points">Points, levels, streaks and badges</h2>
        <ul>
          <li><strong>Points.</strong> You earn points for playing, such as for right answers and for finishing a round. Points are just a way to keep score. They have no cash value.</li>
          <li><strong>Levels.</strong> Your level goes up as your points add up. A level you reach is yours to keep.</li>
          <li><strong>Streaks.</strong> A streak counts the days in a row that you play. Finish a round or make a What Happens Next? pick every day to keep it going.</li>
          <li><strong>Badges.</strong> A badge is a small award for something you have done, like finishing your first round. Once you earn a badge, it is yours for good.</li>
        </ul>
        <p>To see what each award is worth and where each level starts, read <Link href="/how-points-work">How points work</Link>.</p>
      </section>

      <section className="dash-section" id="dashboard" aria-labelledby="help-dashboard">
        <h2 id="help-dashboard">Your dashboard</h2>
        <p>When you are signed in, choose <Link href="/dashboard">My Dashboard</Link> in the top right corner (on a phone, in the menu). It shows your points, level, streak and badges, today&rsquo;s games, and predictions that are waiting for a result.</p>
        <ul>
          <li>To see your past answers, with the right answers beside them, open <Link href="/dashboard/answers">My answers</Link>.</li>
          <li>To see every point you were given and why, open <Link href="/dashboard/points">My points</Link>.</li>
          <li>To change your display name or your leaderboard choice, open <Link href="/dashboard/settings">Settings</Link>.</li>
        </ul>
        <p>All three are links on the dashboard too.</p>
      </section>

      <section className="dash-section" id="leaderboard" aria-labelledby="help-leaderboard">
        <h2 id="help-leaderboard">The leaderboard</h2>
        <p>The <Link href="/leaderboard">leaderboard</Link> ranks players by the points they earned. It is for registered players, so sign in to see it. You can look at this week, this month or all time, for all games or for one game.</p>
        <ul>
          <li><strong>Leave or rejoin.</strong> Open Settings from your dashboard. Choose Leave the leaderboard, and other players no longer see you. Come back any time and choose Rejoin the leaderboard. You always see your own points.</li>
          <li><strong>Change your display name.</strong> Open Settings from your dashboard, type a new name under Display name, and choose Save name.</li>
        </ul>
      </section>

      <section className="dash-section" id="events" aria-labelledby="help-events">
        <h2 id="help-events">Community events</h2>
        <p>Choose Events in the menu to open <Link href="/events">the events calendar</Link>. It lists upcoming local events, soonest first, in Mountain time.</p>
        <p>Know of an event? Fill in the form at the bottom of that page and choose Send in Your Event. You give a title, a date and time, a place and a short description. A link is optional. Our staff look at it before it appears on the calendar.</p>
      </section>

      <section className="dash-section" id="questions" aria-labelledby="help-questions">
        <h2 id="help-questions">Common questions</h2>
        <h3>Why did my second answer not count?</h3>
        <p>Your first answer to a question is the one that counts. You cannot change it, and answering again earns nothing more.</p>
        <h3>Why did my streak go back to 0?</h3>
        <p>A whole day went by with no finished round or What Happens Next? pick. Answering only part of a round does not count the day. Finish a round to start a new streak.</p>
        <h3>When does a prediction pay?</h3>
        <p>If your What Happens Next? pick is right, it pays when the result comes in. A wrong pick earns nothing. Until then it waits on your dashboard, under Predictions waiting for a result.</p>
        <h3>Why did I not get points for an older round?</h3>
        <p>In the quizzes and Fact, Fiction, or Satire, only the newest round pays. An older round still pays for a day after a newer one appears. <Link href="/how-points-work">How points work</Link> has the details.</p>
        <h3>Can I win prizes?</h3>
        <p>No. Points have no cash value and win no prizes. They are a way to keep score and have fun.</p>
        <h3>Why can I not see the leaderboard?</h3>
        <p>It is for registered players who are signed in. <Link href="/login?next=/leaderboard">Sign in</Link> or <Link href="/register">register</Link> to see it.</p>
      </section>
    </main>
  );
}
