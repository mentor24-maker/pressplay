"use client";
/** One drafted game's edit form (PP-50). Field names match what editGame in src/lib/adminGames.js reads. Only what is already there is edited: no adding or removing. */
import { useActionState } from "react";
import { editGameAction } from "../actions";

const wide = { width: "100%", maxWidth: 640 };

function Text({ name, label, defaultValue, rows }) {
  return (
    <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
      <span>{label}</span>
      {rows
        ? <textarea name={name} defaultValue={defaultValue || ""} rows={rows} style={wide} />
        : <input type="text" name={name} defaultValue={defaultValue || ""} style={wide} />}
    </label>
  );
}

function Options({ prefix, options, answer, answerName }) {
  return options.map((o, j) => (
    <div key={j} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
      {answerName && <input type="radio" name={answerName} value={j} defaultChecked={answer === j} aria-label={`Option ${j + 1} is the right answer`} />}
      <input type="text" name={`${prefix}${j}`} defaultValue={o} aria-label={`Option ${j + 1}`} style={wide} />
    </div>
  ));
}

function Fields({ shape, payload }) {
  if (shape === "questions") {
    return payload.questions.map((q, i) => (
      <fieldset key={i} style={{ margin: "12px 0" }}>
        <legend>Question {i + 1}</legend>
        <Text name={`q${i}.question`} label="Question" defaultValue={q.question} />
        <p className="sub" style={{ margin: "4px 0" }}>Options (mark the right one):</p>
        <Options prefix={`q${i}.opt`} options={q.options || []} answer={q.answer} answerName={`q${i}.answer`} />
        <Text name={`q${i}.explanation`} label="Explanation" defaultValue={q.explanation} rows={2} />
      </fieldset>
    ));
  }
  if (shape === "items") {
    return payload.items.map((it, i) => (
      <fieldset key={i} style={{ margin: "12px 0" }}>
        <legend>Headline {i + 1}</legend>
        <p className="sub" style={{ margin: "4px 0" }}>Real headline (not editable): {it.headline}</p>
        <Text name={`i${i}.blanked`} label="Headline with the blank (keep _____ where the word goes)" defaultValue={it.blanked} />
        <Text name={`i${i}.answer`} label="Right answer" defaultValue={it.answer} />
        <p className="sub" style={{ margin: "4px 0" }}>Wrong options:</p>
        <Options prefix={`i${i}.wrong`} options={it.wrong || []} />
      </fieldset>
    ));
  }
  if (shape === "predict") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} />
        <p className="sub" style={{ margin: "4px 0" }}>Options:</p>
        <Options prefix="opt" options={payload.options} />
        <Text name="answer_date" label="Answer date (YYYY-MM-DD)" defaultValue={payload.answer_date} />
      </>
    );
  }
  if (shape === "poll") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} />
        <p className="sub" style={{ margin: "4px 0" }}>Choices (a poll has no right answer):</p>
        <Options prefix="opt" options={payload.choices} />
      </>
    );
  }
  return payload.headlines.map((h, i) => (
    <div key={i} style={{ margin: "10px 0" }}>
      {h.answer === "fact"
        ? <p>Headline {i + 1} (real, not editable): {h.headline}</p>
        : <Text name={`h${i}.headline`} label={`Headline ${i + 1} (${h.answer === "fiction" ? "fiction" : "satire"})`} defaultValue={h.headline} />}
    </div>
  ));
}

export default function EditGameForm({ id, status, shape, payload }) {
  const [state, run, pending] = useActionState(editGameAction, null);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Fields shape={shape} payload={payload} />
      <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {state?.message && <p role="status">{state.message}</p>}
    </form>
  );
}
