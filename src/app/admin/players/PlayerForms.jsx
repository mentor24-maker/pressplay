"use client";
/** The Players page's buttons (PP-62). Remove asks "Really remove?" before it does anything. Results go to the admin's message strip, naming the player (PP-82). */
import { useActionState, useState } from "react";
import { playerAction } from "./actions";
import { useResult, HeldError } from "../MessageStrip";

export function PlayerButtons({ userId, blocked, who = "" }) {
  const [state, action, pending] = useActionState(playerAction, null);
  const held = useResult(`player:${userId}`, state, pending, { subject: who });
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={action} className="btn-row" style={{ display: "inline-flex" }}>
      <input type="hidden" name="user_id" value={userId} />
      {confirming ? (
        <>
          <input type="hidden" name="confirm" value="yes" />
          <span>Remove for good?</span>
          <button type="submit" name="action" value="remove" className="btn btn-sm btn-danger" disabled={pending}>Yes, Remove</button>
          <button type="button" className="btn btn-sm" onClick={() => setConfirming(false)} disabled={pending}>Cancel</button>
        </>
      ) : (
        <>
          <button type="submit" name="action" value={blocked ? "unblock" : "block"} className="btn btn-sm" disabled={pending}>{blocked ? "Unblock" : "Block"}</button>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirming(true)} disabled={pending}>Remove</button>
        </>
      )}
      <HeldError source={`player:${userId}`} text={held} />
    </form>
  );
}
