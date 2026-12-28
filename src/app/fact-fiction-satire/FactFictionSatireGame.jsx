"use client";
/** The playable Fact, Fiction, or Satire round (PP-41): one headline at a time, say what it is, see if you were right (a real one links to its story), a score at the end. */
import { useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { CHOICES } from "@/lib/factFictionSatire";

const LABELS = { fact: "Fact", fiction: "Fiction", satire: "Satire" };
const EXPLAIN = {
  fact: "This headline is real.",
  fiction: "This headline was made up. It sounds believable, but it never ran.",
  satire: "This headline is a joke.",
};

export default function FactFictionSatireGame({ gameId, headlines }) {
  const report = useAnswerReport();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);

  if (index >= headlines.length) {
    return (
      <div className="story game">
        <h3>You got {score} of {headlines.length}.</h3>
        <p className="snippet">A new round comes out each day.</p>
        <p style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => { setIndex(0); setPicked(null); setScore(0); }}>Play again</button>
        </p>
      </div>
    );
  }

  const h = headlines[index];
  const answered = picked !== null;
  const choose = (c) => {
    if (answered) return;
    setPicked(c);
    // The options are sent as the server knows them (CHOICES); the panel shows them with their first letter large.
    report({ gameId, question: h.headline, options: CHOICES, labels: CHOICES.map((x) => LABELS[x]), choice: CHOICES.indexOf(c), answer: CHOICES.indexOf(h.answer) });
    if (c === h.answer) setScore((s) => s + 1);
  };

  return (
    <div className="story game">
      <div className="meta"><span className="chip">Headline {index + 1} of {headlines.length}</span></div>
      <h3>{h.headline}</h3>
      <div className="options">
        {Object.keys(LABELS).map((c) => {
          const state = !answered ? "" : c === h.answer ? " right" : c === picked ? " wrong" : "";
          return <button key={c} type="button" className={`option${state}`} disabled={answered} onClick={() => choose(c)}>{LABELS[c]}</button>;
        })}
      </div>
      {answered && (
        <div className="reveal">
          <p><strong>{picked === h.answer ? "Correct." : "Not quite."}</strong> {EXPLAIN[h.answer]}</p>
          {h.url && <p><a href={h.url} target="_blank" rel="noreferrer">Read the story{h.source ? ` in ${h.source}` : ""} →</a></p>}
          <p style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => { setIndex(index + 1); setPicked(null); }}>
              {index + 1 < headlines.length ? "Next headline" : "See my score"}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
