"use client";
/** One game's Publish / Unpublish / Retire buttons (PP-48). Each reports its result to the admin's message strip, naming the game (PP-82). A button with an `ask` first opens the admin's confirm dialog, naming the game and saying what will happen (PP-83). */
import { publishAction, unpublishAction, retireAction, recordOutcomeAction } from "./actions";
import { useEffect, useState } from "react";
import { useReportedAction, HeldError } from "../MessageStrip";
import ConfirmDialog, { useReturnFocus } from "../ConfirmDialog";
import { useUnsaved, UNSAVED_TEXT } from "./[id]/UnsavedGuard";

/** `ask` = { title, text, goAhead, goAheadKind }: the question in the confirm dialog, the go-ahead button's words, and its colour (a button kind class). No `ask`: the button goes straight ahead. */
function GameForm({ action, id, status, label, kind = "", subject, ask, blocked = false }) {
  const source = `game:${id}:${label}`;
  const [state, run, pending, held] = useReportedAction(source, action, { subject });
  const [asking, setAsking] = useState(false);
  const opener = useReturnFocus(pending);
  // The question closes once the step has started, not on the click: the form must still hold its confirm field when it is sent.
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        ref={opener}
        type={ask ? "button" : "submit"}
        className={`btn ${kind}`}
        disabled={pending || blocked}
        onClick={ask ? () => setAsking(true) : undefined}
      >
        {pending ? "Working…" : label}
      </button>
      {ask && (
        <ConfirmDialog
          open={asking && !blocked}
          onClose={() => setAsking(false)}
          title={ask.title}
          goAhead={<button type="submit" className={`btn ${ask.goAheadKind}`} disabled={pending}>{ask.goAhead}</button>}
        >
          {ask.text}
        </ConfirmDialog>
      )}
      {blocked && <p className="sub">{UNSAVED_TEXT}</p>}
      <HeldError source={source} text={held} />
    </form>
  );
}

/** For a published What Happens Next? question: pick the option that happened and say so (PP-42). */
function OutcomeForm({ id, status, options, outcome, note, subject }) {
  const source = `game:${id}:outcome`;
  const [state, run, pending, held] = useReportedAction(source, recordOutcomeAction, { subject });
  return (
    <form action={run} className="form form-tight">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <label className="field"><span>What Happened</span>
        <select name="outcome" defaultValue={Number.isInteger(outcome) ? String(outcome) : ""} required className="w-long">
          <option value="" disabled>Choose…</option>
          {options.map((o, i) => <option key={i} value={i}>{o}</option>)}
        </select>
      </label>
      <label className="field"><span>One-Line Note (Optional)</span>
        <input type="text" name="note" maxLength={300} defaultValue={note || ""} className="w-long" />
      </label>
      <div><button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Working…" : Number.isInteger(outcome) ? "Correct the Result" : "Record the Result"}</button></div>
      <HeldError source={source} text={held} />
    </form>
  );
}

export default function GameButtons({ id, status, can, approve = false, predict = null, title = "" }) {
  // Daily games reuse one title and a What Happens Next? game has none, so the questions name the game number too, as the message strip does.
  const subject = title ? `Game ${id} "${title}"` : `Game ${id}`;
  const named = subject;
  // Publish works on the saved copy, so it waits while the edit form holds changes that are not saved (PP-118).
  const { unsaved } = useUnsaved();
  return (
    <>
    <div className="btn-row">
      {can.publish && <GameForm action={publishAction} blocked={unsaved} id={id} status={status} subject={subject} kind="btn-save" label={approve ? "Approve and Publish" : "Publish"} ask={approve ? { title: `Approve and publish ${named}?`, text: "You have read every invented headline, and they are fit to show the public. The game goes onto the public site.", goAhead: "Approve and Publish", goAheadKind: "btn-save" } : undefined} />}
      {can.unpublish && <GameForm action={unpublishAction} id={id} subject={subject} status={status} label="Unpublish" ask={{ title: `Unpublish ${named}?`, text: "It leaves the public site. You can publish it again later.", goAhead: "Unpublish", goAheadKind: "btn-primary" }} />}
      {can.retire && <GameForm action={retireAction} id={id} status={status} subject={subject} kind="btn-danger" label="Retire" ask={{ title: `Retire ${named}?`, text: "It leaves the public site for good.", goAhead: "Retire", goAheadKind: "btn-danger" }} />}
    </div>
    {predict && status === "published" && <OutcomeForm subject={subject} id={id} status={status} options={predict.options} outcome={predict.outcome} note={predict.note} />}
    </>
  );
}
