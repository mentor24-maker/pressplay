"use client";
/** One drafted game's edit form (PP-50). Field names match what editGame in src/lib/adminGames.js reads. Only what is already there is edited: no adding or removing. */
import { useActionState } from "react";
import { editGameAction } from "../actions";

const wide = { width: "100%", maxWidth: 640 };

function Text({ name, label, defaultValue, rows, values }) {
  defaultValue = values && name in values ? values[name] : defaultValue;
  return (
    <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>
      <span>{label}</span>
      {rows
        ? <textarea name={name} defaultValue={defaultValue || ""} rows={rows} style={wide} />
        : <input type="text" name={name} defaultValue={defaultValue || ""} style={wide} />}
    </label>
  );
}

function Options({ prefix, options, answer, answerName, values }) {
  if (values && answerName) answer = answerName in values && /^\d+$/.test(values[answerName]) ? Number(values[answerName]) : null;
  return options.map((o, j) => (
    <div key={j} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
      {answerName && <input type="radio" name={answerName} value={j} defaultChecked={answer === j} aria-label={`Option ${j + 1} is the right answer`} />}
      <input type="text" name={`${prefix}${j}`} defaultValue={values && `${prefix}${j}` in values ? values[`${prefix}${j}`] : o} aria-label={`Option ${j + 1}`} style={wide} />
    </div>
  ));
}

function Fields({ shape, payload, values }) {
  if (shape === "questions") {
    return payload.questions.map((q, i) => (
      <fieldset key={i} style={{ margin: "12px 0" }}>
        <legend>Question {i + 1}</legend>
        <Text name={`q${i}.question`} label={typeof q.question !== "string" && typeof q.clue === "string" ? "Clue (the place is hidden)" : "Question"} defaultValue={typeof q.question === "string" ? q.question : q.clue} values={values} />
        <p className="sub" style={{ margin: "4px 0" }}>Options (mark the right one):</p>
        <Options prefix={`q${i}.opt`} options={q.options || []} answer={q.answer} answerName={`q${i}.answer`} values={values} />
        {!(typeof q.question !== "string" && typeof q.clue === "string") && <Text name={`q${i}.explanation`} label="Explanation" defaultValue={q.explanation} rows={2} values={values} />}
      </fieldset>
    ));
  }
  if (shape === "items") {
    return payload.items.map((it, i) => (
      <fieldset key={i} style={{ margin: "12px 0" }}>
        <legend>Headline {i + 1}</legend>
        <p className="sub" style={{ margin: "4px 0" }}>Real headline (not editable): {it.headline}</p>
        <Text name={`i${i}.blanked`} label="Headline with the Blank (Keep _____ Where the Word Goes)" defaultValue={it.blanked} values={values} />
        <Text name={`i${i}.answer`} label="Right Answer" defaultValue={it.answer} values={values} />
        <p className="sub" style={{ margin: "4px 0" }}>Wrong options:</p>
        <Options prefix={`i${i}.wrong`} options={it.wrong || []} values={values} />
      </fieldset>
    ));
  }
  if (shape === "predict") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} values={values} />
        <p className="sub" style={{ margin: "4px 0" }}>Options:</p>
        <Options prefix="opt" options={payload.options} values={values} />
        <Text name="answer_date" label="Answer Date (YYYY-MM-DD)" defaultValue={payload.answer_date} values={values} />
      </>
    );
  }
  if (shape === "poll") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} values={values} />
        <p className="sub" style={{ margin: "4px 0" }}>Choices (a poll has no right answer):</p>
        <Options prefix="opt" options={payload.choices} values={values} />
      </>
    );
  }
  return payload.headlines.map((h, i) => (
    <div key={i} style={{ margin: "10px 0" }}>
      {h.answer === "fact"
        ? <p>Headline {i + 1} (real, not editable): {h.headline}</p>
        : <Text name={`h${i}.headline`} label={`Headline ${i + 1} (${h.answer === "fiction" ? "fiction" : "satire"})`} defaultValue={h.headline} values={values} />}
    </div>
  ));
}

export default function EditGameForm({ id, status, shape, payload }) {
  const [state, run, pending] = useActionState(editGameAction, null);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Fields key={state?.nonce} shape={shape} payload={payload} values={state?.values} />
      <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {state?.message && <p role="status">{state.message}</p>}
    </form>
  );
}
