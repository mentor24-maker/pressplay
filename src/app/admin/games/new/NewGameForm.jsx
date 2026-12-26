"use client";
/** The New game form (PP-74). Its whole state travels as JSON in one hidden field; src/lib/adminGames.js checkNewQuiz does the checking. A refused save leaves the state alone, so nothing typed is lost. */
import { useState, useActionState, startTransition } from "react";
import { createGameAction } from "../actions";
import { useResult, HeldError } from "../../MessageStrip";

const KINDS = { daily_news: "Daily News Quiz", know_your_city: "Know Your City" };
const blankQuestion = () => ({ question: "", options: ["", "", "", ""], answer: null, explanation: "", url: "" });

export default function NewGameForm() {
  const [kind, setKind] = useState("daily_news");
  const [title, setTitle] = useState(KINDS.daily_news);
  const [questions, setQuestions] = useState([blankQuestion()]);
  const [state, run, pending] = useActionState(createGameAction, null);
  const held = useResult("game:new", state, pending, { subject: `New game "${title}"`, saved: true });

  const setQ = (i, patch) => setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const setOpt = (i, j, v) => setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, options: q.options.map((o, m) => (m === j ? v : o)) } : q)));
  const addOpt = (i) => setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, options: [...q.options, ""] } : q)));
  const removeOpt = (i, j) => setQuestions((qs) => qs.map((q, k) => {
    if (k !== i) return q;
    const answer = q.answer === j ? null : q.answer !== null && q.answer > j ? q.answer - 1 : q.answer;
    return { ...q, options: q.options.filter((_, m) => m !== j), answer };
  }));
  const pickKind = (next) => {
    // Keep a title the person changed; swap only the usual one.
    if (title === KINDS[kind]) setTitle(KINDS[next]);
    setKind(next);
  };

  return (
    <form className="form" onSubmit={(e) => {
      // Not action={run}: React resets a form after its action, which unchecks every radio even though the state still holds the marks.
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      startTransition(() => run(fd));
    }}>
      <input type="hidden" name="data" value={JSON.stringify({ kind, title, questions })} />
      <fieldset>
        <legend>Game</legend>
        {Object.entries(KINDS).map(([k, label]) => (
          <label key={k} className="check">
            <input type="radio" name="kind-choice" checked={kind === k} onChange={() => pickKind(k)} /> {label}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Title</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-short" />
      </label>
      {questions.map((q, i) => (
        <fieldset key={i}>
          <legend>Question {i + 1}</legend>
          <label className="field">
            <span>Question</span>
            <input type="text" value={q.question} onChange={(e) => setQ(i, { question: e.target.value })} className="w-long" />
          </label>
          <p className="field-hint">Choices: mark the right one.</p>
          {q.options.map((o, j) => (
            <div key={j} className="btn-row">
              <label className="field-inline"><span>Choice {j + 1}</span><input type="text" value={o} onChange={(e) => setOpt(i, j, e.target.value)} className="w-long" /></label>
              <label className="check"><input type="radio" name={`answer-${i}`} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} aria-label={`Right Answer: Choice ${j + 1}`} /> Right Answer</label>
              <button type="button" className="btn btn-danger" onClick={() => removeOpt(i, j)} aria-label={`Remove Choice ${j + 1}`}>Remove</button>
            </div>
          ))}
          <p><button type="button" className="btn" onClick={() => addOpt(i)}>Add a Choice</button></p>
          <label className="field">
            <span>Explanation</span>
            <textarea value={q.explanation} rows={2} onChange={(e) => setQ(i, { explanation: e.target.value })} className="w-long" />
          </label>
          <label className="field">
            <span>Story Link (Starts with http:// or https://)</span>
            <input type="text" value={q.url} onChange={(e) => setQ(i, { url: e.target.value })} className="w-long" />
          </label>
          <button type="button" className="btn btn-danger" onClick={() => setQuestions((qs) => qs.filter((_, k) => k !== i))}>Remove Question {i + 1}</button>
        </fieldset>
      ))}
      <p><button type="button" className="btn" onClick={() => setQuestions((qs) => [...qs, blankQuestion()])}>Add a Question</button></p>
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Saving…" : "Save as Draft"}</button>
      <HeldError source="game:new" text={held} />
    </form>
  );
}
