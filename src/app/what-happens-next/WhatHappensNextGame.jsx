"use client";
/**
 * The playable What Happens Next? list (PP-42, PP-108). A visitor's picks are kept in
 * this browser only (localStorage), so no account is needed: clearing site
 * data or switching device forgets them. A signed-in player's picks and points
 * live on the account: the page asks /api/my-picks (never cached, only theirs)
 * and shows those on any device. A pick is shown as locked only once the
 * server has saved it there. When a visitor signs in, this browser's picks join
 * the account on the server (a POST to the same route) and are then cleared
 * from the browser, so they can never join a second person's account. If the
 * account cannot be read, the last known picks stay on screen with a Retry. The points come from the points ledger, which is
 * filled when staff record a result; `pointsCorrect` is the rule's value.
 *
 * `preview` (PP-72, the admin game page): picks stay in memory only, browser
 * storage is never read or written, and a question is always open for a pick.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { pointsFor, mergeEarned, earnedTotal, isOpenNow, validPick, todayMountain } from "@/lib/whatHappensNext";

const KEY = "pressplay.whn.picks";
const EARNED_KEY = "pressplay.whn.earned"; // { [gameId]: points }, kept so a visitor's points never shrink
const OWNER_KEY = "pressplay.whn.owner"; // the account whose sign-in left picks in KEY that did not reach it; nobody else may send them

function readPicks() {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

function readOwner() {
  try { return window.localStorage.getItem(OWNER_KEY) || null; } catch { return null; }
}

function readEarned() {
  try {
    const v = JSON.parse(window.localStorage.getItem(EARNED_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export default function WhatHappensNextGame({ predictions, pointsCorrect = null, preview = false }) {
  const report = useAnswerReport();
  const tell = (p, i) => report({ gameId: p.id, question: p.question, options: p.options, choice: i, answer: p.outcome });
  const told = useRef(false); // the panel has something to show: a page refresh must not swap it
  const [picks, setPicks] = useState({}); // this browser's picks (a visitor's)
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState({}); // option highlighted but not yet locked
  const [saveError, setSaveError] = useState(false);
  const [earned, setEarned] = useState({});
  const [today, setToday] = useState(null); // browser's Mountain date; the server's page may be hours stale
  const [session, setSession] = useState(preview ? "out" : "checking"); // checking | in | out | unavailable
  const [account, setAccount] = useState({ picks: {}, points: {}, total: null }); // a signed-in player's own picks and points
  const [accountError, setAccountError] = useState(false); // the account could not be read just now; what shows is the last known
  const [signedOutNote, setSignedOutNote] = useState(false); // the sign-in ended while a pick was being locked
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const ids = predictions.map((p) => p.id).join(",");

  /** Asks the server for the signed-in player's picks. Returns { signedIn, player, picks, points } or null when it could not tell. */
  const readAccount = useCallback(async () => {
    try {
      const res = await fetch(`/api/my-picks?ids=${ids}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === "object" ? data : null;
    } catch { return null; }
  }, [ids]);

  /**
   * Reads the account and says what it found, as { state, mine, player }:
   * "in" (the player's picks and points), "out" (signed out, for certain) or "unavailable" (could not tell).
   */
  const refresh = useCallback(async () => {
    const data = await readAccount();
    if (!data) {
      // One failed read must not turn a signed-in player into a visitor: keep what was last known and offer a retry.
      // Until the first read works nobody knows who is playing, so the page offers no lock and no points (session "unavailable").
      if (sessionRef.current === "in") setAccountError(true); else setSession("unavailable");
      return { state: "unavailable" };
    }
    if (!data.signedIn) { setSession("out"); setAccountError(false); setAccount({ picks: {}, points: {}, total: null }); return { state: "out" }; }
    const mine = { picks: data.picks ?? {}, points: data.points ?? {}, total: Number.isFinite(data.total) ? data.total : null };
    setAccount(mine); setSession("in"); setAccountError(false); setSignedOutNote(false);
    return { state: "in", mine, player: typeof data.player === "string" ? data.player : null };
  }, [readAccount]);

  /** Asks the server to move this browser's visitor answers to the account (and pay them). True when it did, even if there was nothing to move. */
  const claim = useCallback(async () => {
    try {
      const res = await fetch(`/api/my-picks?ids=${ids}`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data?.signedIn;
    } catch { return false; }
  }, [ids]);

  useEffect(() => {
    if (preview) { setToday(todayMountain()); setReady(true); return; }
    const p = readPicks();
    const e = mergeEarned(readEarned(), predictions, p, pointsCorrect);
    try { window.localStorage.setItem(EARNED_KEY, JSON.stringify(e)); } catch { /* points still show this visit */ }
    setPicks(p); setEarned(e); setToday(todayMountain()); setReady(true);
    // Coming back: show how everyone picked on the newest question this reader has picked.
    const picked = predictions.find((x) => validPick(p[x.id], x.options.length) !== null);
    if (picked && !told.current) { told.current = true; tell(picked, p[picked.id]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` only wraps the panel's stable function
  }, [predictions, preview]);

  // Who is playing: check on arrival and whenever someone signs in or out.
  useEffect(() => {
    if (preview) return undefined;
    let live = true;
    const check = async () => {
      const first = await refresh();
      if (!live || first.state !== "in") return;
      let mine = first.mine;
      const who = first.player;
      // Picks left in this browser by a different account (they never reached it) are not this player's: drop them.
      const owner = readOwner();
      if (owner && who && owner !== who) {
        try { window.localStorage.removeItem(KEY); window.localStorage.removeItem(EARNED_KEY); window.localStorage.removeItem(OWNER_KEY); } catch { /* nothing more to do */ }
        setPicks({}); setEarned({});
      }
      // Picks this browser saved as a visitor join the account on the server, even for a question that has closed since
      // (they were made while it was open), and are paid if the result is already in.
      const joined = await claim();
      if (!live) return;
      let sure = joined; // the last read of the account is current, so it is safe to say which picks it holds
      if (joined) {
        const again = await refresh();
        if (!live || again.state === "out") return;
        if (again.state === "in") mine = again.mine; else sure = false;
        // A pick the server never got (the visitor cookie was lost, or the save failed) is sent again, an open question only: a closed one is refused.
        const local = readPicks();
        let sent = false;
        for (const p of predictions) {
          const choice = validPick(local[p.id], p.options.length);
          if (choice !== null && validPick(mine.picks[p.id], p.options.length) === null && isOpenNow(p, todayMountain())) { await tell(p, choice); sent = true; }
        }
        if (sent && live) {
          const last = await refresh();
          if (!live || last.state === "out") return;
          if (last.state === "in") { mine = last.mine; sure = true; } else sure = false;
        }
      }
      if (!live) return;
      // Keep in the browser only what is not safely on the account: an open question whose pick the account does not hold,
      // tied to this account so it can never join a second person's. When the account could not be read at the end, keep everything.
      const local = readPicks();
      const keep = {};
      for (const [id, choice] of Object.entries(local)) {
        const p = predictions.find((x) => String(x.id) === id);
        const held = p && validPick(mine.picks[p.id], p.options.length) !== null;
        if (!sure || (p && !held && isOpenNow(p, todayMountain()))) keep[id] = choice;
      }
      try {
        if (Object.keys(keep).length === 0) { window.localStorage.removeItem(KEY); window.localStorage.removeItem(OWNER_KEY); }
        else { window.localStorage.setItem(KEY, JSON.stringify(keep)); if (who) window.localStorage.setItem(OWNER_KEY, who); }
        window.localStorage.removeItem(EARNED_KEY);
      } catch { /* picks stay; they join nobody twice */ }
      setPicks(keep); setEarned({});
      // Coming back: show how everyone picked on the newest question the account has picked.
      if (!told.current) {
        const picked = predictions.find((x) => validPick(mine.picks[x.id], x.options.length) !== null);
        if (picked) { told.current = true; tell(picked, mine.picks[picked.id]); }
      }
    };
    check();
    window.addEventListener(PLAYER_CHANGED, check);
    return () => { live = false; window.removeEventListener(PLAYER_CHANGED, check); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` only wraps the panel's stable function
  }, [predictions, preview, refresh, claim]);

  const signedIn = session === "in";
  const pickOf = (p) => (signedIn ? validPick(account.picks[p.id], p.options.length) : ready ? validPick(picks[p.id], p.options.length) : null);

  const lock = async (id, i) => {
    const p = predictions.find((x) => x.id === id);
    if (preview) {
      if (!p || p.outcome !== null) return; setPicks((c) => ({ ...c, [id]: i })); return; }
    if (!p || !isOpenNow(p, todayMountain())) { setToday(todayMountain()); return; }
    if (signedIn) {
      // Locked only once the server has it on the account.
      setSaveError(false);
      told.current = true;
      await tell(p, i);
      const r = await refresh();
      if (r.state === "out") {
        // The sign-in ended (another tab, say): the pick was saved under this browser, so keep it here as a visitor's and say so.
        const next = { ...readPicks(), [id]: i };
        try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { setSaveError(true); return; }
        setPicks(next); setSignedOutNote(true);
        return;
      }
      if (r.state !== "in") return; // could not confirm either way: the Retry message shows, and nothing says it is locked
      if (validPick(r.mine.picks[id], p.options.length) === null) setSaveError(true);
      return;
    }
    const next = { ...readPicks(), [id]: i };
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); setSaveError(false); } catch { setSaveError(true); return; }
    setPicks(next);
    told.current = true;
    tell(p, i);
  };

  const unavailable = session === "unavailable"; // not known who is playing: no lock, no points, no "you did not pick"
  const shown = pointsCorrect === null ? null : pointsCorrect;
  // A signed-in player's total is the whole ledger balance (a question that left the page keeps its points), else the page's questions.
  const total = signedIn
    ? (account.total ?? Object.values(account.points).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0))
    : earnedTotal(mergeEarned(earned, predictions, picks, pointsCorrect));

  return (
    <div>
      {ready && !preview && session !== "checking" && !unavailable && (shown !== null || signedIn) && <p className="sub" role="status">Your points: <strong>{total}</strong>{shown !== null && ` (${shown} for each correct pick)`}</p>}
      {(accountError || session === "unavailable") && (
        <p role="alert">We could not reach your account just now{accountError ? ", so what you see may be out of date" : ""}.{" "}
          <button type="button" className="linkbtn" onClick={() => window.dispatchEvent(new Event(PLAYER_CHANGED))}>Retry</button></p>
      )}
      {signedOutNote && <p role="alert"><strong>Your sign-in ended, so your pick is kept in this browser only. Sign in again to save it to your account.</strong></p>}
      {saveError && <p role="alert"><strong>{signedIn ? "Your pick could not be saved to your account, so it was not locked. Try again." : "This browser would not save your pick, so it was not locked."}</strong></p>}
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
                <button type="button" className="btn" disabled={!Number.isInteger(chosen[p.id]) || session === "checking" || unavailable} onClick={() => lock(p.id, chosen[p.id])}>Lock in my pick</button>
              </p>
            )}
            {open && pick !== null && preview && <div className="reveal"><p>Picked. Picks in the preview are not saved.</p></div>}
            {open && pick !== null && !preview && <div className="reveal"><p>Your pick is locked. Come back after {p.answerDate || "the decision"} to see the result.</p></div>}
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
  if (signedIn) return ledgerPoints > 0 ? `You called it: +${ledgerPoints} points.` : "You called it. Your points will show here shortly.";
  return pointsFor(pick, p.outcome, pointsCorrect) > 0 ? `You called it: +${pointsCorrect} points.` : "You called it.";
}
