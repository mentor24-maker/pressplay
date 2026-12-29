"use client";
/**
 * The playable What Happens Next? list (PP-42, PP-108). The server is the only place a pick is kept: for a signed-in
 * player it is on their account, for a visitor it is under the random id in this browser's cookie (saved by
 * /api/answers, read back by /api/my-picks, never cached and only theirs). The browser keeps no copy, so a pick is shown
 * as locked only once the server has saved it, and it is the same on any device a player signs in on.
 * When a visitor signs in, the picks saved under this browser join the account (a POST to /api/my-picks).
 * Every pick is sent with the player the page believes is signed in (`expect`): if the sign-in has changed since, the
 * server refuses it and nothing is saved, so one person's pick is never filed as another's.
 * The points come from the points ledger, which is filled when staff record a result; `pointsCorrect` is the rule's value.
 * A visitor's points are worked out by /api/my-picks from every pick saved under their cookie (the page's questions are only a fallback).
 *
 * `preview` (PP-72, the admin game page): picks stay in memory only, nothing is sent, and a question is always open.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { pointsFor, mergeEarned, earnedTotal, isOpenNow, heldPick, todayMountain } from "@/lib/whatHappensNext";
import { checkSequence } from "@/lib/whnCheck";
import { questionKey } from "@/lib/questionKey";

// What older versions kept in this browser. Nothing is kept there now; the old copies are removed once the page opens.
const OLD_KEYS = ["pressplay.whn.picks", "pressplay.whn.earned", "pressplay.whn.owner"];

export default function WhatHappensNextGame({ predictions, pointsCorrect = null, preview = false }) {
  const report = useAnswerReport();
  const tell = (p, i, expect) => report({ gameId: p.id, question: p.question, options: p.options, choice: i, answer: p.outcome, expect });
  const told = useRef(false); // the panel has something to show: a page refresh must not swap it
  const [previewPicks, setPreviewPicks] = useState({}); // the admin preview only, kept in memory
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState({}); // option highlighted but not yet locked
  const [saveError, setSaveError] = useState(false);
  const [today, setToday] = useState(null); // browser's Mountain date; the server's page may be hours stale
  const [session, setSession] = useState(preview ? "out" : "checking"); // checking | in | out | unavailable
  const [settled, setSettled] = useState(preview); // the check of who is playing, and the move of their earlier picks, has finished
  const [account, setAccount] = useState({ picks: {}, keys: {}, points: {}, total: null }); // the server's picks (and a signed-in player's points) for whoever is playing
  const [accountError, setAccountError] = useState(false); // the account could not be read just now; what shows is the last known
  const [joinFailed, setJoinFailed] = useState(false); // this browser's earlier picks could not join the account yet
  const [changedNote, setChangedNote] = useState(false); // the sign-in changed while a pick was being locked: it was not saved
  const [staleNote, setStaleNote] = useState(false); // the question closed, or was reworded, since this page loaded: nothing was saved and only a reload helps
  const [fullNote, setFullNote] = useState(false); // this question reached the day's limit of picks without an account: the pick was not saved
  const keepNote = useRef(false); // the check that starts next must leave the "sign-in changed" note on screen
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const playerRef = useRef(null); // the account the last good read named
  const startedRef = useRef(0); // reads of the account are numbered in the order they start
  const appliedRef = useRef(0); // the newest read whose reply was used; an older reply is ignored
  const checkRef = useRef(0); // checks of who is playing are numbered too: only the newest finishes
  const ids = predictions.map((p) => p.id).join(",");

  /** Asks the server for the picks (and, signed in, the points). Returns the reply, or null when it could not tell. */
  const readAccount = useCallback(async () => {
    try {
      const res = await fetch(`/api/my-picks?ids=${ids}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === "object" ? data : null;
    } catch { return null; }
  }, [ids]);

  /**
   * Reads the server and says what it found, as { state, mine, player, stale }:
   * "in" (the player's picks and points), "out" (a visitor: only the picks under this browser's cookie) or "unavailable".
   * Reads are numbered: a reply that arrives after a newer read was already used is `stale` and changes nothing on screen
   * (a slow old reply must never put back a pick that has since changed).
   */
  const refresh = useCallback(async () => {
    startedRef.current += 1;
    const seq = startedRef.current;
    const data = await readAccount();
    const fresh = seq >= appliedRef.current;
    if (fresh) appliedRef.current = seq;
    if (!data) {
      // One failed read must not turn a signed-in player into a visitor: keep what was last known and offer a retry.
      // Until the first read works nobody knows who is playing, so the page offers no lock and no points (session "unavailable").
      if (fresh) { if (sessionRef.current === "in" || sessionRef.current === "out") setAccountError(true); else setSession("unavailable"); }
      return { state: "unavailable", stale: !fresh };
    }
    if (!data.signedIn) {
      const mine = { picks: data.picks ?? {}, keys: data.keys ?? {}, points: {}, total: Number.isFinite(data.total) ? data.total : null };
      if (fresh) { setSession("out"); setAccountError(false); setAccount(mine); playerRef.current = null; }
      return { state: "out", mine, stale: !fresh };
    }
    const mine = { picks: data.picks ?? {}, keys: data.keys ?? {}, points: data.points ?? {}, total: Number.isFinite(data.total) ? data.total : null };
    const player = typeof data.player === "string" ? data.player : null;
    if (fresh) { setAccount(mine); setSession("in"); setAccountError(false); playerRef.current = player; }
    return { state: "in", mine, player, stale: !fresh };
  }, [readAccount]);

  /** Asks the server to move the picks saved under this browser's visitor cookie to the account (and pay them). True when it did, even if there was nothing to move. */
  const claim = useCallback(async () => {
    try {
      const res = await fetch(`/api/my-picks?ids=${ids}`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data?.signedIn;
    } catch { return false; }
  }, [ids]);

  useEffect(() => {
    setToday(todayMountain()); setReady(true);
    if (preview) return;
    try { for (const k of OLD_KEYS) window.localStorage.removeItem(k); } catch { /* nothing more to do */ }
  }, [preview]);

  // Who is playing: check on arrival and whenever someone signs in or out. Nothing can be locked until this has finished.
  useEffect(() => {
    if (preview) return undefined;
    let live = true;
    const check = async (attempt = 0) => {
      checkRef.current += 1;
      const mine = checkRef.current;
      const current = () => live && checkRef.current === mine;
      const keep = keepNote.current; keepNote.current = false;
      setSettled(false); setJoinFailed(false); setChangedNote(keep); setFullNote(false); setStaleNote(false);
      // Picks saved under this browser as a visitor join the account on the server, even for a question that has closed
      // since (they were made while it was open), and are paid if the result is already in.
      const done = await checkSequence({ refresh, claim, isCurrent: current });
      if (done.stale) return; // a newer check follows
      if (done.someoneElse) {
        // Another player turned up between the two reads, and no event comes from another tab, so no check would follow on its
        // own: run it again, a few times at most, then say so and let the player lock again.
        if (attempt < 3) { await check(attempt + 1); return; }
        setChangedNote(true); setSettled(true); return;
      }
      if (done.joinFailed) { setJoinFailed(true); setSettled(true); return; } // say so, and offer no lock: the earlier picks are not on the account yet
      const found = done.found;
      setSettled(true);
      if (found.state === "unavailable" || !found.mine) return;
      // Coming back: show how everyone picked on the newest question this player has picked.
      if (!told.current) {
        const picked = predictions.find((x) => heldPick(found.mine, x) !== null);
        if (picked) { told.current = true; tell(picked, heldPick(found.mine, picked), found.state === "in" ? found.player : ""); }
      }
    };
    const onChange = () => { check(0); };
    check(0);
    window.addEventListener(PLAYER_CHANGED, onChange);
    return () => { live = false; window.removeEventListener(PLAYER_CHANGED, onChange); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` only wraps the panel's stable function
  }, [predictions, preview, refresh, claim]);

  const signedIn = session === "in";
  // Locked means the server holds it. While nobody knows who is playing (checking, or the server could not be read) no pick is
  // shown as locked. The admin preview keeps its picks in memory.
  // A pick made on the question as written now is shown only when this page has the same wording and order of options.
  const pickOf = (p) => (preview ? heldPick({ picks: previewPicks, keys: { [p.id]: questionKey(p.question, p.options) } }, p)
    : session === "in" || session === "out" ? heldPick(account, p) : null);

  const lock = async (id, i) => {
    const p = predictions.find((x) => x.id === id);
    if (preview) {
      if (!p || p.outcome !== null) return; setPreviewPicks((c) => ({ ...c, [id]: i })); return; }
    if (!p || !isOpenNow(p, todayMountain())) { setToday(todayMountain()); return; }
    if (!settled || joinFailed || (session !== "in" && session !== "out")) return;
    const expect = signedIn ? playerRef.current : "";
    if (expect === null) return; // signed in, but the account's id is not known: wait for a good read
    setSaveError(false); setChangedNote(false); setFullNote(false); setStaleNote(false);
    told.current = true;
    // The sign-in is not the one this pick was made for: the server saved nothing. Every part of the page that shows who is
    // playing (the header, the panel, this game) checks again, and the note stays on screen.
    const signInChanged = () => { keepNote.current = true; window.dispatchEvent(new Event(PLAYER_CHANGED)); setChangedNote(true); };
    const sent = await tell(p, i, expect);
    if (sent?.conflict) { signInChanged(); return; }
    if (sent?.gone) { await refresh(); report.forget?.(p.id); setStaleNote(true); return; } // the question closed or was reworded: Try again cannot help
    if (sent?.full) { await refresh(); setFullNote(true); return; } // a visitor's pick the server would not take: Try again cannot help
    const r = await refresh();
    if (r.state === "unavailable") { if (!sent) report.forget?.(p.id); return; } // could not confirm either way: the Retry message shows, and nothing says it is locked
    if (r.state === "in" ? r.player !== expect : expect !== "") { signInChanged(); return; } // the sign-in changed meanwhile
    const held = heldPick(r.mine, p);
    if (held === null) {
      // Not on the account. The panel must not send this pick later over whatever the player chooses next.
      report.forget?.(p.id);
      if (sent) setStaleNote(true); else setSaveError(true); // the server answered but kept nothing (the question closed or changed), or it could not be reached
      return;
    }
    if (!sent) tell(p, held, expect); // it was saved though the reply was lost: now the panel may ask about a pick the server holds
  };

  const unavailable = session === "unavailable" || (!preview && (!settled || joinFailed)); // not known who is playing, or their earlier picks are still joining: no lock, no points, no "you did not pick"
  const shown = pointsCorrect === null ? null : pointsCorrect;
  // A signed-in player's total is the whole ledger balance (a question that left the page keeps its points), else the page's questions.
  const picksNow = preview ? previewPicks : account.picks;
  // The server works the total out from every pick they saved (a visitor's too), so a question that left the page keeps its points.
  const total = account.total ?? (signedIn
    ? Object.values(account.points).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0)
    : earnedTotal(mergeEarned({}, predictions, picksNow, pointsCorrect)));

  return (
    <div>
      {ready && !preview && !unavailable && (shown !== null || signedIn) && <p className="sub" role="status">Your points: <strong>{total}</strong>{shown !== null && ` (${shown} for each correct pick)`}</p>}
      {joinFailed && (
        <p role="alert">We could not move the picks you made before signing in to your account just now, so picking is paused.{" "}
          <button type="button" className="linkbtn" onClick={() => window.dispatchEvent(new Event(PLAYER_CHANGED))}>Retry</button></p>
      )}
      {(accountError || session === "unavailable") && (
        <p role="alert">We could not reach your account just now{accountError ? ", so what you see may be out of date" : ""}.{" "}
          <button type="button" className="linkbtn" onClick={() => window.dispatchEvent(new Event(PLAYER_CHANGED))}>Retry</button></p>
      )}
      {changedNote && <p role="alert"><strong>The sign-in changed while your pick was being locked, so it was not saved. Check who is signed in, then lock it again.</strong></p>}
      {fullNote && <p role="alert"><strong>Today&rsquo;s picks without an account on this question are all taken, so yours was not saved. Register free and you can pick now.</strong></p>}
      {staleNote && <p role="alert"><strong>This question has closed or changed since the page loaded, so your pick was not saved. Reload the page to see it as it is now.</strong></p>}
      {saveError && <p role="alert"><strong>Your pick could not be saved, so it was not locked. Try again.</strong></p>}
      {predictions.map((p) => {
        const pick = pickOf(p);
        const open = p.open && (preview || today === null || isOpenNow(p, today));
        const done = p.outcome !== null;
        return (
          <article className="story game" key={p.id}>
            <div className="meta">
              <span className="chip">{done ? "Result in" : open ? "Open" : "Picks closed"}</span>
              {p.answerDate && <span>Decision due {p.answerDate}</span>}
            </div>
            <h3>{p.question}</h3>
            <div className="options">
              {p.options.map((o, i) => {
                const locked = pick !== null || !open;
                const state = done ? (i === p.outcome ? " right" : i === pick ? " wrong" : "") : (i === (pick ?? chosen[p.id]) ? " right" : "");
                return (
                  <button key={i} type="button" className={`option${state}`} disabled={locked}
                    aria-pressed={i === (pick ?? chosen[p.id])}
                    onClick={() => setChosen((c) => ({ ...c, [p.id]: i }))}>
                    {o}{pick === i ? " (your pick)" : ""}
                  </button>
                );
              })}
            </div>
            {open && pick === null && (
              <p style={{ marginTop: 12 }}>
                <button type="button" className="btn" disabled={!Number.isInteger(chosen[p.id]) || unavailable} onClick={() => lock(p.id, chosen[p.id])}>Lock in my pick</button>
              </p>
            )}
            {open && pick !== null && preview && <div className="reveal"><p>Picked. Picks in the preview are not saved.</p></div>}
            {open && pick !== null && !preview && <div className="reveal"><p>Your pick is locked.{shown !== null && ` If it is right, it pays ${shown} points${signedIn ? "" : ". Register free to keep them"}.`} Come back after {p.answerDate || "the decision"} to see the result.</p></div>}
            {!open && !done && <div className="reveal"><p>The decision was due. The result will be posted here once it is confirmed.</p></div>}
            {done && (
              <div className="reveal">
                <p><strong>Result: {p.options[p.outcome]}.</strong>{p.note ? ` ${p.note}` : ""}</p>
                {pick !== null
                  ? <p>{resultLine(p, pick, signedIn, signedIn ? account.points[p.id] : undefined, pointsCorrect)}</p>
                  : !unavailable && <p className="sub">You did not make a pick on this one.</p>}
              </div>
            )}
            {p.url && <p style={{ marginTop: 8 }}><a href={p.url} target="_blank" rel="noreferrer">Read the story{p.source ? ` in ${p.source}` : ""} →</a></p>}
          </article>
        );
      })}
    </div>
  );
}

/** The line under a result for a player who picked: what they earned. A signed-in player's figure is the ledger's; a visitor's is worked out here. */
function resultLine(p, pick, signedIn, ledgerPoints, pointsCorrect) {
  const right = pick === p.outcome;
  if (!right) return "Not this time: 0 points.";
  if (signedIn) {
    if (ledgerPoints > 0) return `You called it: +${ledgerPoints} points.`;
    return pointsCorrect === null ? "You called it." : "You called it. Your points will show here shortly."; // no rule, no points to wait for
  }
  return pointsFor(pick, p.outcome, pointsCorrect) > 0 ? `You called it: +${pointsCorrect} points.` : "You called it.";
}
