"use client";
/**
 * The playable What Happens Next? list (PP-42). A reader's picks are kept in
 * this browser only (localStorage), so no account is needed: clearing site
 * data or switching device forgets them. Points are worked out from the picks
 * and the recorded outcomes, never stored.
 *
 * `preview` (PP-72, the admin game page): picks stay in memory only, browser
 * storage is never read or written, and a question is always open for a pick.
 */
import { useEffect, useRef, useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { POINTS_CORRECT, pointsFor, mergeEarned, earnedTotal, isOpenNow, validPick, todayMountain } from "@/lib/whatHappensNext";

const KEY = "pressplay.whn.picks";
const EARNED_KEY = "pressplay.whn.earned"; // { [gameId]: points }, kept so points never shrink

function readPicks() {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

function readEarned() {
  try {
    const v = JSON.parse(window.localStorage.getItem(EARNED_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export default function WhatHappensNextGame({ predictions, preview = false }) {
  const report = useAnswerReport();
  const tell = (p, i) => report({ gameId: p.id, question: p.question, options: p.options, choice: i, answer: p.outcome });
  const told = useRef(false); // the panel has something to show: a page refresh must not swap it
  const [picks, setPicks] = useState({});
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState({}); // option highlighted but not yet locked
  const [saveError, setSaveError] = useState(false);
  const [earned, setEarned] = useState({});
  const [today, setToday] = useState(null); // browser's Mountain date; the server's page may be hours stale

  useEffect(() => {
    if (preview) { setToday(todayMountain()); setReady(true); return; }
    const p = readPicks();
    const e = mergeEarned(readEarned(), predictions, p);
    try { window.localStorage.setItem(EARNED_KEY, JSON.stringify(e)); } catch { /* points still show this visit */ }
    setPicks(p); setEarned(e); setToday(todayMountain()); setReady(true);
    // Coming back: show how everyone picked on the newest question this reader has picked.
    const picked = predictions.find((x) => validPick(p[x.id], x.options.length) !== null);
    if (picked && !told.current) { told.current = true; tell(picked, p[picked.id]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` only wraps the panel's stable function
  }, [predictions, preview]);

  const lock = (id, i) => {
    const p = predictions.find((x) => x.id === id);
    if (preview) {
      if (!p || p.outcome !== null) return; setPicks((c) => ({ ...c, [id]: i })); return; }
    if (!p || !isOpenNow(p, todayMountain())) { setToday(todayMountain()); return; }
    const next = { ...readPicks(), [id]: i };
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); setSaveError(false); } catch { setSaveError(true); return; }
    setPicks(next);
    told.current = true;
    tell(p, i);
  };

  const total = earnedTotal(mergeEarned(earned, predictions, picks));

  return (
    <div>
      {ready && !preview && <p className="sub" role="status">Your points: <strong>{total}</strong> ({POINTS_CORRECT} for each correct pick)</p>}
      {saveError && <p role="alert"><strong>This browser would not save your pick, so it was not locked.</strong></p>}
      {predictions.map((p) => {
        const pick = ready ? validPick(picks[p.id], p.options.length) : null;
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
                <button type="button" className="btn" disabled={!Number.isInteger(chosen[p.id])} onClick={() => lock(p.id, chosen[p.id])}>Lock in my pick</button>
              </p>
            )}
            {open && pick !== null && preview && <div className="reveal"><p>Picked. Picks in the preview are not saved.</p></div>}
            {open && pick !== null && !preview && <div className="reveal"><p>Your pick is locked. Come back after {p.answerDate || "the decision"} to see the result.</p></div>}
            {!open && !done && <div className="reveal"><p>The decision was due. The result will be posted here once it is confirmed.</p></div>}
            {done && (
              <div className="reveal">
                <p><strong>Result: {p.options[p.outcome]}.</strong>{p.note ? ` ${p.note}` : ""}</p>
                {pick !== null
                  ? <p>{pointsFor(pick, p.outcome) > 0 ? `You called it: +${POINTS_CORRECT} points.` : "Not this time: 0 points."}</p>
                  : <p className="sub">You did not make a pick on this one.</p>}
              </div>
            )}
            {p.url && <p style={{ marginTop: 8 }}><a href={p.url} target="_blank" rel="noreferrer">Read the story{p.source ? ` in ${p.source}` : ""} →</a></p>}
          </article>
        );
      })}
    </div>
  );
}
