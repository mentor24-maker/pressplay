"use client";
/** The New game form (PP-74). Its whole state travels as JSON in one hidden field; src/lib/adminGames.js checkNewQuiz does the checking. A refused save leaves the state alone, so nothing typed is lost. */
import { useState, useActionState, startTransition } from "react";
import { createGameAction } from "../actions";

const wide = { width: "100%", maxWidth: 640 };
const KINDS = { daily_news: "Daily News Quiz", know_your_city: "Know Your City" };
const blankQuestion = () => ({ question: "", options: ["", "", "", ""], answer: null, explanation: "", url: "" });

export default function NewGameForm() {
  const [kind, setKind] = useState("daily_news");
  const [title, setTitle] = useState(KINDS.daily_news);
  const [questions, setQuestions] = useState([blankQuestion()]);
  const [state, run, pending] = useActionState(createGameAction, null);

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
    <form onSubmit={(e) => {
      // Not action={run}: React resets a form after its action, which unchecks every radio even though the state still holds the marks.
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      startTransition(() => run(fd));
    }}>
      <input type="hidden" name="data" value={JSON.stringify({ kind, title, questions })} />
      <fieldset style={{ margin: "12px 0" }}>
        <legend>Game</legend>
        {Object.entries(KINDS).map(([k, label]) => (
          <label key={k} style={{ marginRight: 16 }}>
            <input type="radio" name="kind-choice" checked={kind === k} onChange={() => pickKind(k)} /> {label}
          </label>
        ))}
      </fieldset>
      <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
        <span>Title</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} style={wide} />
      </label>
      {questions.map((q, i) => (
        <fieldset key={i} style={{ margin: "12px 0" }}>
          <legend>Question {i + 1}</legend>
          <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
            <span>Question</span>
            <input type="text" value={q.question} onChange={(e) => setQ(i, { question: e.target.value })} style={wide} />
          </label>
          <p className="sub" style={{ margin: "4px 0" }}>Choices (Mark the Right One):</p>
          {q.options.map((o, j) => (
            <div key={j} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
              <input type="radio" name={`answer-${i}`} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} aria-label={`Choice ${j + 1} is the right answer`} />
              <input type="text" value={o} onChange={(e) => setOpt(i, j, e.target.value)} aria-label={`Choice ${j + 1}`} style={wide} />
              <button type="button" className="btn" onClick={() => removeOpt(i, j)} aria-label={`Remove Choice ${j + 1}`}>Remove</button>
            </div>
          ))}
          <p><button type="button" className="btn" onClick={() => addOpt(i)}>Add a Choice</button></p>
          <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
            <span>Explanation</span>
            <textarea value={q.explanation} rows={2} onChange={(e) => setQ(i, { explanation: e.target.value })} style={wide} />
          </label>
          <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
            <span>Story Link (Starts with http:// or https://)</span>
            <input type="text" value={q.url} onChange={(e) => setQ(i, { url: e.target.value })} style={wide} />
          </label>
          <button type="button" className="btn" onClick={() => setQuestions((qs) => qs.filter((_, k) => k !== i))}>Remove Question {i + 1}</button>
        </fieldset>
      ))}
      <p><button type="button" className="btn" onClick={() => setQuestions((qs) => [...qs, blankQuestion()])}>Add a Question</button></p>
      <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : "Save as Draft"}</button>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
    </form>
  );
}
