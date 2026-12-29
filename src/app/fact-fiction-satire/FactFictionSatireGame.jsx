"use client";
/**
 * The playable Fact, Fiction, or Satire round (PP-41): one headline at a time, say what it is, see if you were right (a real one links to its story), a score at the end.
 * The public page sends no answers (PP-105): the server tells the player after each pick. A headline that carries its own
 * `answer` (the admin preview) is worked out here and saved nowhere.
 */
import { useState } from "react";
import { useAnswerReport } from "@/components/answerReport";
import { CHOICES } from "@/lib/factFictionSatire";
import { QuestionPoints, RoundPoints } from "@/components/RoundPoints";
import { questionKey } from "@/lib/questionKey";

const LABELS = { fact: "Fact", fiction: "Fiction", satire: "Satire" };
const EXPLAIN = {
  fact: "This headline is real.",
  fiction: "This headline was made up. It sounds believable, but it never ran.",
  satire: "This headline is a joke.",
};

export default function FactFictionSatireGame({ gameId: pageGameId, headlines: pageHeadlines }) {
  const report = useAnswerReport();
  // The round the player started stays theirs: a page refresh (registering refreshes it) may bring a newer round, and the reply held below belongs to this one.
  const [{ gameId, headlines }] = useState({ gameId: pageGameId, headlines: pageHeadlines });
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [reveal, setReveal] = useState(null); // { answer: index in CHOICES, source, url } once known
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false); // the server no longer plays this game: reload the page
  const [score, setScore] = useState(0);
  const [again, setAgain] = useState(false); // playing it again: the first answer counts, so no points are shown (PP-132)
  const saves = headlines[0]?.answer === undefined; // the admin preview carries its own answers and saves nothing

  if (index >= headlines.length) {
    return (
      <div className="story game">
        <h3>You got {score} of {headlines.length}.</h3>
        <p className="snippet">A new round comes out each day.</p>
        {saves && !again && <RoundPoints gameId={gameId} />}
        {saves && again && <p className="points-end" role="status">You played this round before, so your first answer counts and there are no points this time.</p>}
        <p style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => { setIndex(0); setPicked(null); setReveal(null); setFailed(false); setScore(0); setAgain(true); }}>Play again</button>
        </p>
      </div>
    );
  }

  const h = headlines[index];
  const answered = picked !== null;
  const local = h.answer !== undefined;
  const settle = async (c) => {
    setFailed(false);
    // The options are sent as the server knows them (CHOICES); the panel shows them with their first letter large.
    const entry = { gameId, question: h.headline, options: CHOICES, labels: CHOICES.map((x) => LABELS[x]), choice: CHOICES.indexOf(c) };
    let got = null;
    try {
      if (local) { report({ ...entry, answer: CHOICES.indexOf(h.answer) }); got = { answer: CHOICES.indexOf(h.answer), source: h.source, url: h.url }; }
      else got = await report(entry);
    } catch { got = null; }
    if (got?.gone) { setGone(true); return; }
    if (!got || !Number.isInteger(got.answer)) { setFailed(true); return; }
    setReveal(got);
    if (CHOICES.indexOf(c) === got.answer) setScore((s) => s + 1);
  };
  const choose = (c) => {
    if (answered) return;
    setPicked(c);
    settle(c);
  };

  return (
    <div className="story game">
      <div className="meta"><span className="chip">Headline {index + 1} of {headlines.length}</span></div>
      <h3>{h.headline}</h3>
      <div className="options">
        {Object.keys(LABELS).map((c) => {
          const state = !reveal ? "" : c === CHOICES[reveal.answer] ? " right" : c === picked ? " wrong" : "";
          return <button key={c} type="button" className={`option${state}`} disabled={answered} onClick={() => choose(c)}>{LABELS[c]}</button>;
        })}
      </div>
      {answered && !reveal && (
        <div className="reveal" aria-live="polite">
          {gone
            ? <p>This game has changed since you opened it. <button type="button" className="linkbtn" onClick={() => window.location.reload()}>Reload the page</button></p>
            : failed
            ? <p>We couldn’t check your answer. <button type="button" className="linkbtn" onClick={() => settle(picked)}>Retry</button></p>
            : <p>Checking your answer…</p>}
        </div>
      )}
      {reveal && (
        <div className="reveal">
          <p><strong>{picked === CHOICES[reveal.answer] ? "Correct." : "Not quite."}</strong> {EXPLAIN[CHOICES[reveal.answer]]}
            {saves && !again && picked === CHOICES[reveal.answer] && <> <QuestionPoints key={index} gameId={gameId} question={questionKey(h.headline, CHOICES)} picked={CHOICES.indexOf(picked)} /></>}
          </p>
          {reveal.url && <p><a href={reveal.url} target="_blank" rel="noreferrer">Read the story{reveal.source ? ` in ${reveal.source}` : ""} →</a></p>}
          <p style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => { setIndex(index + 1); setPicked(null); setReveal(null); setFailed(false); }}>
              {index + 1 < headlines.length ? "Next headline" : "See my score"}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
