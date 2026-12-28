"use client";
/** The playable Know Your City quiz (PP-37): one question at a time, an explanation and source link after each answer, a score at the end. */
import { useState } from "react";
import { recordGameEvent } from "@/components/recordGameEvent";
import { useAnswerReport } from "@/components/answerReport";

/** `gameId` goes with each answer to the results panel (PP-104). `track` (PP-90) names the game in the anonymous reader counts; without it nothing is recorded. */
export default function KnowYourCityGame({ gameId, questions, name = "Know Your City", closingLine, track }) {
  const record = (kind) => { if (track) recordGameEvent(track, kind); };
  const report = useAnswerReport();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const done = index >= questions.length;

  if (done) {
    return (
      <div className="story game">
        <h3>You got {score} of {questions.length}.</h3>
        {closingLine === undefined
          ? <p className="snippet">A new {name} comes out each day.</p>
          : closingLine ? <p className="snippet">{closingLine}</p> : null}
        <p style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => { setIndex(0); setPicked(null); setScore(0); }}>Play again</button>
        </p>
      </div>
    );
  }

  const q = questions[index];
  const answered = picked !== null;
  const choose = (i) => {
    if (answered) return;
    setPicked(i);
    report({ gameId, question: q.question, options: q.options, choice: i, answer: q.answer });
    if (index === 0) record("start");
    if (i === q.answer) setScore((s) => s + 1);
  };

  return (
    <div className="story game">
      <div className="meta"><span className="chip">Question {index + 1} of {questions.length}</span></div>
      <h3>{q.question}</h3>
      <div className="options">
        {q.options.map((o, i) => {
          const state = !answered ? "" : i === q.answer ? " right" : i === picked ? " wrong" : "";
          return (
            <button key={i} type="button" className={`option${state}`} disabled={answered} onClick={() => choose(i)}>{o}</button>
          );
        })}
      </div>
      {answered && (
        <div className="reveal">
          <p><strong>{picked === q.answer ? "Correct." : "Not quite."}</strong> {q.explanation}</p>
          {/* A link into the same page (the sample newspaper, PP-89) stays in this tab. */}
          {q.url?.startsWith("#") && <p><a href={q.url} onClick={() => record("story")}>See it in the story</a></p>}
          {q.url && !q.url.startsWith("#") && <p><a href={q.url} target="_blank" rel="noreferrer">Read the story{q.source ? ` in ${q.source}` : ""} →</a></p>}
          <p style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => { if (index + 1 === questions.length) record("finish"); setIndex(index + 1); setPicked(null); }}>
              {index + 1 < questions.length ? "Next question" : "See my score"}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
