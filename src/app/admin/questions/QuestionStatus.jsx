"use client";
/** One question's status list and Change button (PP-99). Its result goes to the admin's message strip, naming the question. */
import { changeQuestionStatus } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";
import { STATUSES, STATUS_LABELS } from "@/lib/readerQuestions";

export default function QuestionStatus({ id, status, who = "" }) {
  const source = `question:${id}`;
  const [state, run, pending, held] = useReportedAction(source, changeQuestionStatus, { subject: who ? `Question from ${who}` : `Question ${id}` });
  return (
    <form action={run} className="row-form">
      <input type="hidden" name="id" value={id} />
      <label className="field-inline"><span>Status</span>
        <select name="status" defaultValue={status}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
      </label>
      <button type="submit" className="btn btn-sm" disabled={pending}>{pending ? "Working…" : "Change"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}
