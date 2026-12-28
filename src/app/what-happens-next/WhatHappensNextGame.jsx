"use client";
/**
 * The playable What Happens Next? list (PP-42, PP-108). A visitor's picks are kept in
 * this browser only (localStorage), so no account is needed: clearing site
 * data or switching device forgets them. A signed-in player's picks and points
 * live on the account: the page asks /api/my-picks (never cached, only theirs)
 * and shows those on any device. A pick is shown as locked only once the
 * server has saved it there. When a visitor signs in, this browser's picks join
 * the account on the server (a POST to the same route). A pick the server never
 * received stays in the browser, stored with its question's key and its owner
 * (src/lib/whnBrowserPicks.js), and is only ever shown or sent once the account
 * check has finished and both match. If the account cannot be read, the last
 * known account picks stay on screen with a Retry and no browser pick is shown.
 * The points come from the points ledger, which is filled when staff record a
 * result; `pointsCorrect` is the rule's value.
 *
 * `preview` (PP-72, the admin game page): picks stay in memory only, browser
 * storage is never read or written, and a question is always open for a pick.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { pointsFor, mergeEarned, earnedTotal, isOpenNow, validPick, todayMountain } from "@/lib/whatHappensNext";
import { makeEntry, parseStored, picksToKeep, picksToSend, visitorPicks, isNewestRead } from "@/lib/whnBrowserPicks";

const KEY = "pressplay.whn.picks"; // { [gameId]: { choice, key, owner } }, see whnBrowserPicks.js
const EARNED_KEY = "pressplay.whn.earned"; // { [gameId]: points }, kept so a visitor's points never shrink
const OLD_OWNER_KEY = "pressplay.whn.owner"; // an older version's owner marker; the owner now lives in each pick

function readStored() {
  try { return parseStored(window.localStorage.getItem(KEY)); } catch { return {}; }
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
  const playerRef = useRef(null); // the account the last good read named
  const startedRef = useRef(0); // reads of the account are numbered in the order they start
  const appliedRef = useRef(0); // the newest read whose reply was used; an older reply is ignored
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
   * Reads the account and says what it found, as { state, mine, player, stale }:
   * "in" (the player's picks and points), "out" (signed out, for certain) or "unavailable" (could not tell).
   * Reads are numbered: a reply that arrives after a newer read was already used is `stale` and changes nothing on screen
   * (a slow old reply must never put back a pick that has since been locked).
   */
  const refresh = useCallback(async () => {
    startedRef.current += 1;
    const seq = startedRef.current;
    const data = await readAccount();
    const fresh = isNewestRead(seq, appliedRef.current);
    if (fresh) appliedRef.current = seq;
    if (!data) {
      // One failed read must not turn a signed-in player into a visitor: keep what was last known and offer a retry.
      // Until the first read works nobody knows who is playing, so the page offers no lock and no points (session "unavailable").
      if (fresh) { if (sessionRef.current === "in") setAccountError(true); else setSession("unavailable"); }
      return { state: "unavailable", stale: !fresh };
    }
    if (!data.signedIn) {
      if (fresh) { setSession("out"); setAccountError(false); setAccount({ picks: {}, points: {}, total: null }); playerRef.current = null; }
      return { state: "out", stale: !fresh };
    }
    const mine = { picks: data.picks ?? {}, points: data.points ?? {}, total: Number.isFinite(data.total) ? data.total : null };
    const player = typeof data.player === "string" ? data.player : null;
    if (fresh) { setAccount(mine); setSession("in"); setAccountError(false); setSignedOutNote(false); playerRef.current = player; }
    return { state: "in", mine, player, stale: !fresh };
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
    // Nothing from the browser is read, shown or sent here: that waits for the account check below.
    setToday(todayMountain()); setReady(true);
  }, [preview]);

  // Who is playing: check on arrival and whenever someone signs in or out. Browser picks are used only after this finishes.
  useEffect(() => {
    if (preview) return undefined;
    let live = true;
    const dropEarned = () => { try { window.localStorage.removeItem(EARNED_KEY); window.localStorage.removeItem(OLD_OWNER_KEY); } catch { /* nothing more to do */ } };
    const check = async () => {
      const first = await refresh();
      if (!live) return;
      if (first.state === "out") {
        // A visitor: the picks this browser holds for the questions as they are written now are theirs.
        const seen = visitorPicks(readStored(), predictions);
        const e = mergeEarned(readEarned(), predictions, seen, pointsCorrect);
        try { window.localStorage.setItem(EARNED_KEY, JSON.stringify(e)); } catch { /* points still show this visit */ }
        setPicks(seen); setEarned(e);
        // Coming back: show how everyone picked on the newest question this reader has picked.
        const picked = predictions.find((x) => validPick(seen[x.id], x.options.length) !== null);
        if (picked && !told.current) { told.current = true; tell(picked, seen[picked.id]); }
        return;
      }
      if (first.state !== "in" || !first.player) return;
      let mine = first.mine;
      const who = first.player;
      // Picks this browser saved as a visitor join the account on the server, even for a question that has closed since
      // (they were made while it was open), and are paid if the result is already in.
      const joined = await claim();
      if (!live) return;
      let sure = joined; // the last read of the account is current, so it is safe to say which picks it holds
      if (joined) {
        const again = await refresh();
        if (!live || again.state === "out" || (again.state === "in" && again.player !== who)) return;
        if (again.state === "in") mine = again.mine; else sure = false;
        // A pick the server never got (the visitor cookie was lost, or the save failed) is sent again: only an open question,
        // only a pick made on the question as it is written now, and only a visitor's or this player's own.
        const resend = picksToSend({ stored: readStored(), predictions, held: mine.picks, player: who, today: todayMountain() });
        for (const { prediction, choice } of resend) await tell(prediction, choice);
        if (resend.length > 0 && live) {
          const last = await refresh();
          if (!live || last.state === "out" || (last.state === "in" && last.player !== who)) return;
          if (last.state === "in") { mine = last.mine; sure = true; } else sure = false;
        }
      }
      if (!live) return;
      // Keep in the browser only what is not safely on the account, tied to this account so it can never join a second
      // person's. When the account could not be read at the end, keep everything.
      const keep = picksToKeep({ stored: readStored(), predictions, held: mine.picks, player: who, today: todayMountain(), sure });
      try {
        if (Object.keys(keep).length === 0) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, JSON.stringify(keep));
      } catch { /* picks stay; they join nobody twice */ }
      dropEarned();
      setPicks({}); setEarned({});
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
  }, [predictions, preview, refresh, claim, pointsCorrect]);

  const signedIn = session === "in";
  // Locked means the account holds it (signed in) or this browser holds it for a visitor. While nobody knows who is
  // playing (checking, or the account could not be read) no pick is shown as locked.
  const pickOf = (p) => (signedIn ? validPick(account.picks[p.id], p.options.length) : session === "out" ? validPick(picks[p.id], p.options.length) : null);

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
        // The sign-in ended (another tab, say): the pick was saved under this browser, so keep it here, tied to the
        // account it was made under, and say so.
        const next = { ...readStored(), [id]: makeEntry(p, i, playerRef.current) };
        try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { setSaveError(true); return; }
        setPicks((c) => ({ ...c, [id]: i })); setSignedOutNote(true);
        return;
      }
      if (r.state !== "in") return; // could not confirm either way: the Retry message shows, and nothing says it is locked
      if (validPick(r.mine.picks[id], p.options.length) === null) setSaveError(true);
      return;
    }
    const next = { ...readStored(), [id]: makeEntry(p, i) };
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); setSaveError(false); } catch { setSaveError(true); return; }
    setPicks((c) => ({ ...c, [id]: i }));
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
  if (signedIn) {
    if (ledgerPoints > 0) return `You called it: +${ledgerPoints} points.`;
    return pointsCorrect === null ? "You called it." : "You called it. Your points will show here shortly."; // no rule, no points to wait for
  }
  return pointsFor(pick, p.outcome, pointsCorrect) > 0 ? `You called it: +${pointsCorrect} points.` : "You called it.";
}
