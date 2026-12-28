"use client";
/** One drafted game's edit form (PP-50). Field names match what editGame in src/lib/adminGames.js reads. Only what is already there is edited: no adding or removing. */
import { editGameAction } from "../actions";
import { useReportedAction, HeldError } from "../../MessageStrip";
import { useEffect, useRef } from "react";
import { useUnsaved, formIsDirty } from "./UnsavedGuard";

function Text({ name, label, defaultValue, rows, values }) {
  const saved = defaultValue || "";
  defaultValue = values && name in values ? values[name] : defaultValue;
  return (
    <label className="field">
      <span>{label}</span>
      {rows
        ? <textarea name={name} defaultValue={defaultValue || ""} data-saved={saved} rows={rows} className="w-long" />
        : <input type="text" name={name} defaultValue={defaultValue || ""} data-saved={saved} className="w-long" />}
    </label>
  );
}

function Options({ prefix, options, answer, answerName, values }) {
  const savedAnswer = answer;
  if (values && answerName) answer = answerName in values && /^\d+$/.test(values[answerName]) ? Number(values[answerName]) : null;
  return options.map((o, j) => (
    <div key={j} className="btn-row">
      <label className="field-inline"><span>Option {j + 1}</span><input type="text" name={`${prefix}${j}`} defaultValue={values && `${prefix}${j}` in values ? values[`${prefix}${j}`] : o} data-saved={o} className="w-long" /></label>
      {answerName && <label className="check"><input type="radio" name={answerName} value={j} defaultChecked={answer === j} data-saved={savedAnswer === j ? "1" : ""} aria-label={`Right Answer: Option ${j + 1}`} /> Right Answer</label>}
    </div>
  ));
}

function Fields({ shape, payload, values }) {
  if (shape === "questions") {
    return payload.questions.map((q, i) => (
      <fieldset key={i}>
        <legend>Question {i + 1}</legend>
        <Text name={`q${i}.question`} label={typeof q.question !== "string" && typeof q.clue === "string" ? "Clue (The Place Is Hidden)" : "Question"} defaultValue={typeof q.question === "string" ? q.question : q.clue} values={values} />
        <p className="field-hint">Options (Mark the Right One):</p>
        <Options prefix={`q${i}.opt`} options={q.options || []} answer={q.answer} answerName={`q${i}.answer`} values={values} />
        {!(typeof q.question !== "string" && typeof q.clue === "string") && <Text name={`q${i}.explanation`} label="Explanation" defaultValue={q.explanation} rows={2} values={values} />}
      </fieldset>
    ));
  }
  if (shape === "items") {
    return payload.items.map((it, i) => (
      <fieldset key={i}>
        <legend>Headline {i + 1}</legend>
        <p className="field-hint">Real headline (not editable): {it.headline}</p>
        <Text name={`i${i}.blanked`} label="Headline with the Blank (Keep _____ Where the Word Goes)" defaultValue={it.blanked} values={values} />
        <Text name={`i${i}.answer`} label="Right Answer" defaultValue={it.answer} values={values} />
        <p className="field-hint">Wrong options:</p>
        <Options prefix={`i${i}.wrong`} options={it.wrong || []} values={values} />
      </fieldset>
    ));
  }
  if (shape === "predict") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} values={values} />
        <p className="field-hint">Options:</p>
        <Options prefix="opt" options={payload.options} values={values} />
        <Text name="answer_date" label="Answer Date (YYYY-MM-DD)" defaultValue={payload.answer_date} values={values} />
      </>
    );
  }
  if (shape === "poll") {
    return (
      <>
        <Text name="question" label="Question" defaultValue={payload.question} values={values} />
        <p className="field-hint">Choices (a poll has no right answer):</p>
        <Options prefix="opt" options={payload.choices} values={values} />
      </>
    );
  }
  return payload.headlines.map((h, i) => (
    <div key={i} className="headline-item">
      {h.answer === "fact"
        ? <p>Headline {i + 1} (real, not editable): {h.headline}</p>
        : <Text name={`h${i}.headline`} label={`Headline ${i + 1} (${h.answer === "fiction" ? "Fiction" : "Satire"})`} defaultValue={h.headline} values={values} />}
    </div>
  ));
}

export default function EditGameForm({ id, status, shape, payload }) {
  const source = `game:${id}:edit`;
  const [state, run, pending, held] = useReportedAction(source, editGameAction, { subject: `Game ${id}`, saved: true });
  const { setUnsaved } = useUnsaved();
  const form = useRef(null);
  const check = () => setUnsaved(formIsDirty(form.current));
  // After a Save (done, refused, or saved but not kept as AI feedback) the form redraws; look again once it has settled. A refusal keeps the typed words, so it stays unsaved; a save leaves the fields equal to the new saved copy.
  useEffect(() => {
    check();
    const t = setTimeout(check, 0);
    return () => clearTimeout(t);
  }, [state, payload]);
  return (
    <form ref={form} action={run} className="form" onInput={check} onChange={check}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Fields key={state?.nonce} shape={shape} payload={payload} values={state?.values} />
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}
