"use client";
/** The Players page's buttons (PP-62). Remove asks "Really remove?" before it does anything. */
import { useActionState, useState } from "react";
import { playerAction } from "./actions";

export function PlayerButtons({ userId, blocked }) {
  const [state, action, pending] = useActionState(playerAction, null);
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={action} style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <input type="hidden" name="user_id" value={userId} />
      {confirming ? (
        <>
          <input type="hidden" name="confirm" value="yes" />
          <span>Remove for good?</span>
          <button type="submit" name="action" value="remove" disabled={pending}>Yes, remove</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={pending}>Cancel</button>
        </>
      ) : (
        <>
          <button type="submit" name="action" value={blocked ? "unblock" : "block"} disabled={pending}>{blocked ? "Unblock" : "Block"}</button>
          <button type="button" onClick={() => setConfirming(true)} disabled={pending}>Remove</button>
        </>
      )}
      {state?.error && <span role="alert"><strong>{state.error}</strong></span>}
      {state?.message && <span role="status">{state.message}</span>}
    </form>
  );
}
