"use client";
/**
 * A game and, beside it, how everyone answered the question just finished
 * (PP-104; Normie's Current Poll and Previous Results). Anyone can play. The
 * figures are for registered players: anyone else is invited to register, in
 * the panel, so they keep their place in the game and see the figures at once.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import RegisterForm from "@/app/register/RegisterForm";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { AnswerReport } from "@/components/answerReport";
import { checkPlayer } from "@/lib/playerAuth";
import { questionKey, shares, compareLine } from "@/lib/questionKey";
import { lastPickPlan, asPlayer, panelKeeps, isForgettable } from "@/lib/whnLastPick";

export default function PlayBoard({ path, children }) {
  const [player, setPlayer] = useState("checking"); // checking | signed-in | signed-out | unavailable
  const [last, setLast] = useState(null); // the question just answered
  const [figures, setFigures] = useState(null); // { mine, counts } for `last`, or null
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false); // the server no longer plays the last question
  const [revealed, setRevealed] = useState(null); // the right answer's index, as the server sent it for `last`
  const lastRef = useRef(null);
  // One at a time: the first answer's reply brings the visitor cookie, and a second sent before it would count as another person.
  const queue = useRef(Promise.resolve());
  // The question whose last try got no reply: its next try is a Retry of the same attempt, so the server does not mistake the answer
  // the first try saved for an earlier play (PP-132).
  const lostRef = useRef(null);

  /** The panel has nothing to ask about any more: a What Happens Next? pick the server does not hold is forgotten (no Retry, nothing sent later). */
  const forgetPick = useCallback((entry) => {
    if (lastRef.current !== entry) return;
    lastRef.current = null;
    setLast(null); setFigures(null); setFailed(false); setGone(false); setRevealed(null);
  }, []);
  const forget = useCallback((gameId) => { if (isForgettable(lastRef.current, gameId)) forgetPick(lastRef.current); }, [forgetPick]);

  const send = useCallback(async (entry) => {
    setFailed(false);
    const asked = questionKey(entry.question, entry.options);
    const retry = lostRef.current === `${entry.gameId}:${asked}`;
    const post = async () => {
      const res = await fetch("/api/answers", {
        method: "POST",
        // `expect` (What Happens Next?, PP-108): who the pick was made for, "" for a visitor. If the sign-in has changed the server refuses it.
        headers: { "Content-Type": "application/json", ...(typeof entry.expect === "string" ? { "X-Expect-Player": entry.expect } : {}) },
        keepalive: true, // an answer given just before leaving the page still counts
        signal: AbortSignal.timeout(15000), // a stuck save must not hold up the ones after it
        body: JSON.stringify({ gameId: entry.gameId, question: asked, choice: entry.choice, ...(retry ? { retry: true } : {}) }),
      });
      if (res.status === 409) return { conflict: true }; // the sign-in is not the one the pick was made for: nothing was saved
      if (res.status === 404) return { gone: true }; // the game was unpublished or edited since this page loaded: Retry cannot help
      return res.ok ? res.json() : null;
    };
    queue.current = queue.current.then(post).catch(() => null); // null: shown as failed below
    const data = await queue.current;
    lostRef.current = data ? null : `${entry.gameId}:${asked}`;
    if (lastRef.current === entry) { // else a newer answer has taken the panel
      if (!panelKeeps(entry, data)) forgetPick(entry); // a pick that was not saved, or was refused as full: the game says so, and the panel must never send it later
      else if (!data) setFailed(true);
      else if (data.conflict) { lastRef.current = null; setLast(null); setFigures(null); } // the pick was made for someone else: nothing was saved, so the panel starts again (never "Loading…")
      else if (data.gone) { setGone(true); setFigures(null); }
      else {
        setPlayer(data.registered ? "signed-in" : "signed-out");
        setFigures(data.registered ? { mine: data.mine, counts: data.counts } : null);
        setRevealed(Number.isInteger(data.reveal?.answer) ? data.reveal.answer : null);
      }
    }
    return data;
  }, [forgetPick]);

  // The game waits on this: the reply carries the right answer, so it is shown only once the answer is in (PP-105).
  const report = useCallback((entry) => {
    lastRef.current = entry;
    setLast(entry);
    setFigures(null);
    setGone(false);
    setRevealed(null);
    return send(entry).then((data) => (data?.conflict ? { conflict: true } : data?.gone ? { gone: true }
      : typeof entry.expect === "string" ? (data ? (data.full ? { full: true } : { ok: true, reveal: data.reveal ?? null }) : null) // What Happens Next?: `full`, or `ok` when the server answered, so the game can tell a closed question from a failed save
        : data?.reveal ? { ...data.reveal, status: typeof data.status === "string" ? data.status : "unknown" } : null)); // the quizzes keep their reply, and whether it was a first answer (PP-132)
  }, [send]);

  const reportWithForget = useMemo(() => Object.assign((entry) => report(entry), { forget }), [report, forget]);

  // Moves the picks saved under this browser as a visitor to the account that just signed in. The player's id, or null.
  const join = useCallback(async () => {
    try {
      const res = await fetch("/api/my-picks", { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.signedIn && typeof data.player === "string" ? data.player : null;
    } catch { return null; }
  }, []);

  const check = useCallback(async () => {
    const { status } = await checkPlayer(() => fetch("/api/player", { cache: "no-store" }));
    setPlayer(status);
    if (status !== "signed-in") { setFigures(null); return; }
    const entry = lastRef.current;
    const plan = lastPickPlan(entry);
    if (plan === "none") return;
    if (plan === "resend") { send(entry); return; } // just signed in: show the figures (a pick made for someone else is refused by the server)
    // The last pick was a visitor's: it is asked for again as the player who signed in, once the picks have joined the account.
    // Asking with the old "visitor" label would be refused, and the panel would never get its figures.
    setFailed(false);
    const player = await join();
    if (lastRef.current !== entry) return; // a newer answer has taken the panel
    if (!player) { setFailed(true); return; }
    const mine = asPlayer(entry, player);
    lastRef.current = mine;
    setLast(mine);
    send(mine);
  }, [send, join]);
  useEffect(() => {
    check();
    window.addEventListener(PLAYER_CHANGED, check);
    return () => window.removeEventListener(PLAYER_CHANGED, check);
  }, [check]);

  return (
    <AnswerReport.Provider value={reportWithForget}>
      <div className="playboard">
        <div className="playboard-game">{children}</div>
        <aside className="results" aria-label="How everyone answered">
          <p className="results-label">How Everyone Answered</p>
          <div aria-live="polite">
            {player === "signed-out" && <Invitation path={path} answered={!!last} />}
            {player === "signed-in" && !last && <p>Answer a question, and this is where you see how other players answered it.</p>}
            {player === "signed-in" && last && gone && <p>This game has changed, so there are no figures for that question.</p>}
            {player === "signed-in" && last && figures && <Results entry={{ ...last, answer: revealed ?? last.answer ?? null }} figures={figures} />}
            {(player === "checking" || (player === "signed-in" && last && !figures && !failed && !gone)) && <p>Loading…</p>}
            {(player === "unavailable" || (player === "signed-in" && failed)) && (
              <p>{last ? "The results could not be loaded." : "We couldn’t check your sign-in. You can still play."}{" "}
                <button type="button" className="linkbtn" onClick={() => check()}>Retry</button>
              </p>
            )}
          </div>
        </aside>
      </div>
    </AnswerReport.Provider>
  );
}

function Invitation({ path, answered }) {
  const [open, setOpen] = useState(false);
  const signIn = `/login?next=${encodeURIComponent(path)}`;
  return (
    <>
      <h2>{answered ? "Did your community agree with you?" : "How do you compare?"}</h2>
      <p>
        {answered
          ? "Register free to see how other players answered that one, and every question you play."
          : "Play as much as you like. Register free to see how your answers compare with others in your community."}
      </p>
      {open
        ? <RegisterForm signInHref={signIn} />
        : (
          <>
            <p><button type="button" className="btn" onClick={() => setOpen(true)}>Register to Compare</button></p>
            <p className="results-note">Already registered? <Link href={signIn}>Sign in</Link></p>
          </>
        )}
    </>
  );
}

function Results({ entry, figures }) {
  const { counts, mine } = figures;
  const pct = shares(counts);
  const total = counts.reduce((sum, n) => sum + n, 0);
  return (
    <>
      <h2>{entry.question}</h2>
      <ul className="bars">
        {(entry.labels || entry.options).map((option, i) => {
          const marks = [i === mine && "your answer", i === entry.answer && "correct"].filter(Boolean).join(", ");
          return (
            <li key={i}>
              <div className="bar-text">
                <span>{option}{marks && <strong> ({marks})</strong>}</span>
                <span className="bar-figure">{pct[i]}% · {counts[i].toLocaleString("en-US")}</span>
              </div>
              <div className="bar" aria-hidden="true"><div className={i === entry.answer ? "right" : undefined} style={{ width: `${pct[i]}%` }} /></div>
            </li>
          );
        })}
      </ul>
      <p>{compareLine({ counts, mine, answer: entry.answer })}</p>
      <p className="results-note">{total.toLocaleString("en-US")} {total === 1 ? "answer" : "answers"} so far. Your first answer is the one that counts.</p>
    </>
  );
}
