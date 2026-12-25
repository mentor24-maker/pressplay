"use client";
/** The five slots of Today's Five (PP-52): one story choice per slot and a Save button. A refused save keeps what was chosen and lists every problem. */
import { useActionState } from "react";
import { savePicksAction } from "./actions";

export default function PicksForm({ stories, initial }) {
  const [state, run, pending] = useActionState(savePicksAction, null);
  const values = state?.values || initial;
  return (
    <form action={run} key={state?.nonce || "saved"} style={{ display: "grid", gap: 10, maxWidth: 720 }}>
      {values.map((guid, i) => (
        <label key={i} style={{ display: "grid", gap: 4 }}>
          <strong>Slot {i + 1}</strong>
          <select name={`slot${i + 1}`} defaultValue={guid}>
            <option value="">Choose a Story…</option>
            {stories.map((s) => (
              <option key={s.guid} value={s.guid}>{s.title} — {s.source}, {s.ago}</option>
            ))}
          </select>
        </label>
      ))}
      <div>
        <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {state?.error && (
        <div role="alert">
          {state.problems?.length ? <ul>{state.problems.map((p) => <li key={p}><strong>{p}</strong></li>)}</ul> : <p><strong>{state.error}</strong></p>}
        </div>
      )}
      {state?.message && <p role="status">{state.message}</p>}
    </form>
  );
}
