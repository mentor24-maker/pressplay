"use client";
/** One game's Publish / Unpublish / Retire buttons (PP-48). Each shows the action's plain error beside it, as the Users page does. */
import { useActionState } from "react";
import { publishAction, unpublishAction, retireAction } from "./actions";

function Result({ state }) {
  if (state?.error) return <p role="alert"><strong>{state.error}</strong></p>;
  if (state?.message) return <p role="status">{state.message}</p>;
  return null;
}

function GameForm({ action, id, status, label, confirm }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        type="submit"
        className="btn"
        disabled={pending}
        onClick={confirm ? (e) => { if (!window.confirm(`Are you sure? ${confirm}`)) e.preventDefault(); } : undefined}
      >
        {pending ? "Working…" : label}
      </button>
      <Result state={state} />
    </form>
  );
}

export default function GameButtons({ id, status, can, approve = false }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {can.publish && <GameForm action={publishAction} id={id} status={status} label={approve ? "Approve and publish" : "Publish"} confirm={approve ? "You have read every invented headline, and they are fit to show the public." : undefined} />}
      {can.unpublish && <GameForm action={unpublishAction} id={id} status={status} label="Unpublish" confirm="Unpublish this game? It leaves the public site." />}
      {can.retire && <GameForm action={retireAction} id={id} status={status} label="Retire" confirm="Retire this game? It leaves the public site for good." />}
    </div>
  );
}
