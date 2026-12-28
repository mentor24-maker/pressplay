"use client";
/** The lessons the AI follows (PP-111): each can be switched off, changed or deleted, and staff can write their own. */
import { useEffect, useState } from "react";
import { addLessonAction, editLessonAction, switchLessonAction, deleteLessonAction, refreshLessonsAction } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";
import ConfirmDialog, { useReturnFocus } from "../ConfirmDialog";

const MAX_LESSON = 160; // gameLessons.js checks it again; that file is not loaded here because it carries the AI client

export function RefreshButton({ kind, label }) {
  const source = `lessons:${kind}:refresh`;
  const [, run, pending, held] = useReportedAction(source, refreshLessonsAction, { subject: label, working: `${label}: the AI is reading your feedback…` });
  return (
    <form action={run}>
      <input type="hidden" name="kind" value={kind} />
      <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Reading…" : "Update Lessons Now"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}

export function AddLessonForm({ kind, label }) {
  const source = `lessons:${kind}:add`;
  const [state, run, pending, held] = useReportedAction(source, addLessonAction, { subject: "Your lesson" });
  const [text, setText] = useState("");
  const [scope, setScope] = useState(kind);
  // A refused lesson stays in the box; an added one leaves it.
  useEffect(() => { if (state?.message) setText(""); }, [state]);
  return (
    <form action={run} className="form">
      <label className="field"><span>Your Lesson, in One Sentence</span>
        <textarea name="text" rows={2} required maxLength={MAX_LESSON} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about places readers know, not dates." className="w-long" />
      </label>
      <label className="field"><span>For</span>
        <select name="kind" value={scope} onChange={(e) => setScope(e.target.value)} className="w-short">
          <option value={kind}>{label}</option>
          <option value="all">All games</option>
        </select>
      </label>
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Adding…" : "Add Lesson"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}

function SwitchForm({ lesson, subject }) {
  const source = `lesson:${lesson.id}:switch`;
  const [, run, pending, held] = useReportedAction(source, switchLessonAction, { subject });
  return (
    <form action={run}>
      <input type="hidden" name="id" value={lesson.id} />
      <input type="hidden" name="enabled" value={lesson.enabled ? "no" : "yes"} />
      <button type="submit" className="btn btn-sm" disabled={pending}>{pending ? "Working…" : lesson.enabled ? "Turn Off" : "Turn On"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}

function DeleteForm({ lesson, subject }) {
  const source = `lesson:${lesson.id}:delete`;
  const [, run, pending, held] = useReportedAction(source, deleteLessonAction, { subject });
  const [asking, setAsking] = useState(false);
  const opener = useReturnFocus(pending);
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={lesson.id} />
      <button ref={opener} type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => setAsking(true)}>{pending ? "Working…" : "Delete"}</button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Delete the lesson "${lesson.text}"?`}
        goAhead={<button type="submit" className="btn btn-danger" disabled={pending}>Delete</button>}
      >
        The AI stops following it, and may suggest it again later. To keep it from coming back, turn it off instead.
      </ConfirmDialog>
      <HeldError source={source} text={held} />
    </form>
  );
}

function EditForm({ lesson, subject, onDone }) {
  const source = `lesson:${lesson.id}:edit`;
  const [state, run, pending, held] = useReportedAction(source, editLessonAction, { subject, saved: true });
  const [text, setText] = useState(lesson.text);
  useEffect(() => { if (state?.message) onDone(); }, [state, onDone]);
  return (
    <form action={run} className="form">
      <input type="hidden" name="id" value={lesson.id} />
      <label className="field"><span>Lesson</span>
        <textarea name="text" rows={2} required maxLength={MAX_LESSON} value={text} onChange={(e) => setText(e.target.value)} className="w-long" />
      </label>
      <div className="btn-row">
        <button type="submit" className="btn btn-save btn-sm" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" className="btn btn-sm" onClick={onDone}>Cancel</button>
      </div>
      <HeldError source={source} text={held} />
    </form>
  );
}

/** Where a lesson came from: a person, or the ratings and edits behind it. */
function Why({ lesson }) {
  if (lesson.source === "staff") return <p className="field-hint">Written by your newsroom{lesson.kind === "all" ? ", for all games" : ""}.</p>;
  return (
    <details>
      <summary>{lesson.why}{lesson.edited ? " Reworded by your newsroom." : ""}</summary>
      <ul>
        {lesson.evidence.map((e) => (
          <li key={e.id}>
            {e.source === "edit" ? "Edited" : e.rating === "good" ? "Good" : "Needs Work"}: {e.title}
            {e.reasons?.length > 0 && ` (${e.reasons.join(", ")})`}
            {e.note && <> “{e.note}”</>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Lesson({ lesson }) {
  const [editing, setEditing] = useState(false);
  const [done] = useState(() => () => setEditing(false));
  const subject = `Lesson "${lesson.text}"`;
  return (
    <li>
      {editing ? <EditForm lesson={lesson} subject={subject} onDone={done} /> : (
        <>
          <p>{lesson.enabled ? null : <span className="chip">Off</span>} {lesson.text}</p>
          <Why lesson={lesson} />
          <div className="btn-row">
            <SwitchForm lesson={lesson} subject={subject} />
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>Edit</button>
            <DeleteForm lesson={lesson} subject={subject} />
          </div>
        </>
      )}
    </li>
  );
}
