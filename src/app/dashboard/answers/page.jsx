/**
 * PressPlay Today — a player's own answers (PP-129).
 *
 * Each question the player answered, their answer, the right one and the story link, newest first, 20 to a page. The right
 * answer is only ever shown for a question this player has answered (rows come from their saved answers), and never for a
 * prediction with no result. Reads on the server for the signed-in player only. Never cached.
 */
import Link from "next/link";
import { loadAnswers } from "@/lib/playerProgress";
import RetryButton from "../RetryButton";
import { playerSession } from "../playerSession";

export const dynamic = "force-dynamic";

const RESULT_WORDS = { right: "Right", wrong: "Not this time", waiting: "Waiting for the result", closed: "Closed without a result" };

function Shell({ children }) {
  return (
    <main className="wrap dash">
      <p className="dash-note"><Link href="/dashboard">← My dashboard</Link></p>
      <h1>My answers</h1>
      {children}
    </main>
  );
}

export default async function AnswersPage({ searchParams }) {
  const raw = (await searchParams)?.page;
  const page = typeof raw === "string" && /^\d{1,6}$/.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
  const who = await playerSession("/dashboard/answers");
  if (who.trouble) return <Shell><div className="dash-card" role="alert"><p><strong>{who.trouble}</strong></p><RetryButton /></div></Shell>;

  const result = await loadAnswers(who.admin, who.playerId, page);
  if (result.error) {
    console.error(`The answers page could not be read: ${result.error}`);
    return <Shell><div className="dash-card" role="alert"><p><strong>We could not read your answers.</strong></p><p>Nothing is lost. Your answers are safe; this page just could not read them.</p><RetryButton /></div></Shell>;
  }
  if (result.noProfile) {
    return <Shell><div className="dash-card"><p>This account does not have a player profile, so there are no answers to show. Staff accounts do not play for points.</p></div></Shell>;
  }

  const a = result.answers;
  if (a.total === 0) {
    return <Shell><p className="sub">Your answers, beside the right ones.</p><div className="dash-card"><p>You have not answered anything yet. <Link href="/daily-news-quiz">Play a round</Link> and your answers will show here.</p></div></Shell>;
  }
  return (
    <Shell>
      <p className="sub">Your answers beside the right ones, newest first. You have given {a.total.toLocaleString("en-US")}.</p>
      {a.rows.length === 0 && <div className="dash-card"><p>There is nothing on this page. <Link href={a.pages > 1 ? `/dashboard/answers?page=${a.pages}` : "/dashboard/answers"}>Go to the last page of answers</Link>.</p></div>}
      <ul className="dash-list">
        {a.rows.map((r) => (
          <li key={r.id}>
            <span>
              {r.state === "ok" && r.question}
              {r.state === "changed" && "This question has been rewritten since you answered it, so it can no longer be marked."}
              {r.state === "gone" && "The game this answer was for has been deleted."}
              <br />
              <span className="dash-note">
                {r.game}{r.when ? ` · ${r.when}` : ""}
                {r.choice ? ` · you answered: ${r.choice}` : ""}
                {r.result && r.result !== "waiting" && r.result !== "closed" && r.right ? ` · right answer: ${r.right}` : ""}
                {r.result === "waiting" ? " · the result is not in yet" : ""}
              </span>
              {r.url && <><br /><a className="dash-note" href={r.url} target="_blank" rel="noopener noreferrer">{r.source ? `Read the story (${r.source})` : "Read the story"}</a></>}
            </span>
            {r.result && <span className={`dash-state dash-${r.result}`}>{RESULT_WORDS[r.result]}</span>}
          </li>
        ))}
      </ul>
      {a.pages > 1 && a.rows.length > 0 && (
        <nav className="dash-pager" aria-label="Pages of answers">
          {a.page > 1 ? <Link href={a.page === 2 ? "/dashboard/answers" : `/dashboard/answers?page=${a.page - 1}`}>← Newer</Link> : <span />}
          <span className="dash-note">Page {a.page} of {a.pages}</span>
          {a.page < a.pages ? <Link href={`/dashboard/answers?page=${a.page + 1}`}>Older →</Link> : <span />}
        </nav>
      )}
    </Shell>
  );
}
