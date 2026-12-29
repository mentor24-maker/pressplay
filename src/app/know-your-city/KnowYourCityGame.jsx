"use client";
/**
 * The playable Know Your City quiz (PP-37): one question at a time, an explanation and source link after each answer, a score at the end.
 * The public pages send no answers (PP-105): the right one comes back from the server once the player has answered. A question that
 * carries its own `answer` (the admin preview, the sample newspaper page) is worked out here and saved nowhere.
 */
import { useState } from "react";
import { recordGameEvent } from "@/components/recordGameEvent";
import { useAnswerReport } from "@/components/answerReport";
import { QuestionPoints, RoundPoints } from "@/components/RoundPoints";
import { questionKey } from "@/lib/questionKey";

/** `gameId` goes with each answer to the results panel (PP-104). `track` (PP-90) names the game in the anonymous reader counts; without it nothing is recorded. */
export default function KnowYourCityGame({ gameId: pageGameId, questions: pageQuestions, name = "Know Your City", closingLine, track }) {
  const record = (kind) => { if (track) recordGameEvent(track, kind); };
  const report = useAnswerReport();
  // The game the player started stays theirs: a page refresh (registering refreshes it) may bring a newer game, and the reply held below belongs to this one.
  const [{ gameId, questions }] = useState({ gameId: pageGameId, questions: pageQuestions });
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [reveal, setReveal] = useState(null); // { answer, explanation, source, url } once known
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false); // the server no longer plays this game: reload the page
  const [score, setScore] = useState(0);
  const [again, setAgain] = useState(false); // playing it again: the first answer counts, so no points are shown (PP-132)
  const saves = questions[0]?.answer === undefined; // the admin preview and the sample page carry their own answers and save nothing
  const done = index >= questions.length;

  if (done) {
    return (
      <div className="story game">
        <h3>You got {score} of {questions.length}.</h3>
        {closingLine === undefined
          ? <p className="snippet">A new {name} comes out each day.</p>
          : closingLine ? <p className="snippet">{closingLine}</p> : null}
        {saves && !again && <RoundPoints gameId={gameId} />}
        {saves && again && <p className="points-end" role="status">You played this round before, so your first answer counts and there are no points this time.</p>}
        <p style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => { setIndex(0); setPicked(null); setReveal(null); setFailed(false); setScore(0); setAgain(true); }}>Play again</button>
        </p>
      </div>
    );
  }

  const q = questions[index];
  const answered = picked !== null; // chosen: no second click, even while the right answer is on its way
  // Ask for the right answer. Failing is shown, never guessed at; Retry asks again with the same choice.
  const settle = async (i) => {
    setFailed(false);
    let got = null;
    try {
      if (q.answer !== undefined) { report({ gameId, question: q.question, options: q.options, choice: i, answer: q.answer }); got = q; }
      else got = await report({ gameId, question: q.question, options: q.options, choice: i });
    } catch { got = null; }
    if (got?.gone) { setGone(true); return; }
    if (!got || !Number.isInteger(got.answer)) { setFailed(true); return; }
    setReveal(got);
    if (i === got.answer) setScore((s) => s + 1);
  };
  const choose = (i) => {
    if (answered) return;
    setPicked(i);
    if (index === 0) record("start");
    settle(i);
  };
  const next = () => { if (index + 1 === questions.length) record("finish"); setIndex(index + 1); setPicked(null); setReveal(null); setFailed(false); };

  return (
    <div className="story game">
      <div className="meta"><span className="chip">Question {index + 1} of {questions.length}</span></div>
      <h3>{q.question}</h3>
      <div className="options">
        {q.options.map((o, i) => {
          const state = !reveal ? "" : i === reveal.answer ? " right" : i === picked ? " wrong" : "";
          return (
            <button key={i} type="button" className={`option${state}`} disabled={answered} onClick={() => choose(i)}>{o}</button>
          );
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
          <p><strong>{picked === reveal.answer ? "Correct." : "Not quite."}</strong> {reveal.explanation}
            {saves && !again && picked === reveal.answer && <> <QuestionPoints key={index} gameId={gameId} question={questionKey(q.question, q.options)} picked={picked} /></>}
          </p>
          {/* A link into the same page (the sample newspaper, PP-89) stays in this tab. */}
          {reveal.url?.startsWith("#") && <p><a href={reveal.url} onClick={() => record("story")}>See it in the story</a></p>}
          {reveal.url && !reveal.url.startsWith("#") && <p><a href={reveal.url} target="_blank" rel="noreferrer">Read the story{reveal.source ? ` in ${reveal.source}` : ""} →</a></p>}
          <p style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={next}>
              {index + 1 < questions.length ? "Next question" : "See my score"}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
