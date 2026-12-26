"use client";
/** One game's Publish / Unpublish / Retire buttons (PP-48). Each reports its result to the admin's message strip, naming the game (PP-82). */
import { useActionState } from "react";
import { publishAction, unpublishAction, retireAction, recordOutcomeAction } from "./actions";
import { useResult, HeldError } from "../MessageStrip";

function GameForm({ action, id, status, label, confirm, kind = "", subject }) {
  const [state, run, pending] = useActionState(action, null);
  const source = `game:${id}:${label}`;
  const held = useResult(source, state, pending, { subject });
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        type="submit"
        className={`btn ${kind}`}
        disabled={pending}
        onClick={confirm ? (e) => { if (!window.confirm(`Are you sure? ${confirm}`)) e.preventDefault(); } : undefined}
      >
        {pending ? "Working…" : label}
      </button>
      <HeldError source={source} text={held} />
    </form>
  );
}

/** For a published What Happens Next? question: pick the option that happened and say so (PP-42). */
function OutcomeForm({ id, status, options, outcome, note, subject }) {
  const [state, run, pending] = useActionState(recordOutcomeAction, null);
  const source = `game:${id}:outcome`;
  const held = useResult(source, state, pending, { subject });
  return (
    <form action={run} className="form" style={{ marginTop: "var(--space-2)" }}>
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
  const subject = title ? `Game ${id} "${title}"` : `Game ${id}`;
  return (
    <>
    <div className="btn-row">
      {can.publish && <GameForm action={publishAction} id={id} status={status} subject={subject} kind="btn-save" label={approve ? "Approve and Publish" : "Publish"} confirm={approve ? "You have read every invented headline, and they are fit to show the public." : undefined} />}
      {can.unpublish && <GameForm action={unpublishAction} id={id} subject={subject} status={status} label="Unpublish" confirm="Unpublish this game? It leaves the public site." />}
      {can.retire && <GameForm action={retireAction} id={id} status={status} subject={subject} kind="btn-danger" label="Retire" confirm="Retire this game? It leaves the public site for good." />}
    </div>
    {predict && status === "published" && <OutcomeForm subject={subject} id={id} status={status} options={predict.options} outcome={predict.outcome} note={predict.note} />}
    </>
  );
}
