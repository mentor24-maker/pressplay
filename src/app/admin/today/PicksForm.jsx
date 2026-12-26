"use client";
/** The five slots of Today's Five (PP-52): one story choice per slot and a Save button. A refused save keeps what was chosen and lists every problem. */
import { useActionState } from "react";
import { savePicksAction } from "./actions";
import { useResult, HeldError } from "../MessageStrip";

export default function PicksForm({ stories, initial }) {
  const [state, run, pending] = useActionState(savePicksAction, null);
  const values = state?.values || initial;
  // The strip gets one line; the full list of problems stays beside the form.
  const held = useResult("picks", state, pending, {
    subject: "Today's Five",
    working: "Today's Five: Saving…",
    saved: true,
    errorText: state?.problems?.length ? `Today's Five was not saved: ${state.problems.length} ${state.problems.length === 1 ? "problem" : "problems"} are listed under the slots.` : "",
  });
  return (
    <form action={run} key={state?.nonce || "saved"} className="form">
      {values.map((guid, i) => (
        <label key={i} className="field">
          <span>Slot {i + 1}</span>
          <select name={`slot${i + 1}`} defaultValue={guid} className="w-long">
            <option value="">Choose a Story…</option>
            {stories.map((s) => (
              <option key={s.guid} value={s.guid}>{s.title} — {s.source}, {s.ago}</option>
            ))}
          </select>
        </label>
      ))}
      <div>
        <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {state?.problems?.length > 0 && (
        <ul className="admin-problems">{state.problems.map((p) => <li key={p}><strong>{p}</strong></li>)}</ul>
      )}
      {!state?.problems?.length && <HeldError source="picks" text={held} />}
    </form>
  );
}
