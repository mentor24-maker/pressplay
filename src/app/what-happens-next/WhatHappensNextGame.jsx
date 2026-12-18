"use client";
/**
 * The playable What Happens Next? list (PP-42). A reader's picks are kept in
 * this browser only (localStorage), so no account is needed: clearing site
 * data or switching device forgets them. Points are worked out from the picks
 * and the recorded outcomes, never stored.
 */
import { useEffect, useState } from "react";
import { POINTS_CORRECT, pointsFor, totalPoints } from "@/lib/whatHappensNext";

const KEY = "pressplay.whn.picks";

function readPicks() {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export default function WhatHappensNextGame({ predictions }) {
  const [picks, setPicks] = useState({});
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState({}); // option highlighted but not yet locked
  const [saveError, setSaveError] = useState(false);

  useEffect(() => { setPicks(readPicks()); setReady(true); }, []);

  const lock = (id, i) => {
    const next = { ...readPicks(), [id]: i };
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); setSaveError(false); } catch { setSaveError(true); return; }
    setPicks(next);
  };

  const total = totalPoints(predictions, picks);

  return (
    <div>
      {ready && <p className="sub" role="status">Your points: <strong>{total}</strong> ({POINTS_CORRECT} for each correct pick)</p>}
      {saveError && <p role="alert"><strong>This browser would not save your pick, so it was not locked.</strong></p>}
      {predictions.map((p) => {
        const pick = ready && Number.isInteger(picks[p.id]) && picks[p.id] < p.options.length ? picks[p.id] : null;
        const done = p.outcome !== null;
        return (
          <article className="story game" key={p.id}>
            <div className="meta">
              <span className="chip">{done ? "Result in" : p.open ? "Open" : "Picks closed"}</span>
              {p.answerDate && <span>Decision due {p.answerDate}</span>}
            </div>
            <h3>{p.question}</h3>
            <div className="options">
              {p.options.map((o, i) => {
                const locked = pick !== null || !p.open;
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
            {p.open && pick === null && (
              <p style={{ marginTop: 12 }}>
                <button type="button" className="btn" disabled={!Number.isInteger(chosen[p.id])} onClick={() => lock(p.id, chosen[p.id])}>Lock in my pick</button>
              </p>
            )}
            {p.open && pick !== null && <div className="reveal"><p>Your pick is locked. Come back after {p.answerDate || "the decision"} to see the result.</p></div>}
            {!p.open && !done && <div className="reveal"><p>The decision was due. The result will be posted here once it is confirmed.</p></div>}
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
