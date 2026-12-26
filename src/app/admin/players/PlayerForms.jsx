"use client";
/** The Players page's buttons (PP-62). Remove opens the admin's confirm dialog, naming the player, before it does anything (PP-83). Results go to the admin's message strip, naming the player (PP-82). */
import { useEffect, useState } from "react";
import { playerAction } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";
import { Trash2 } from "lucide-react";
import ConfirmDialog, { useReturnFocus } from "../ConfirmDialog";

export function PlayerButtons({ userId, blocked, who = "" }) {
  const [state, action, pending, held] = useReportedAction(`player:${userId}`, playerAction, { subject: who });
  const [asking, setAsking] = useState(false);
  // Block, Unblock and Remove share one form and one `pending`, so the keyboard goes back to whichever of them started the step.
  const opener = useReturnFocus(pending);
  const remember = (e) => { opener.current = e.currentTarget; };
  // The question closes once the step has started, not on the click: the form must still hold its confirm field when it is sent.
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={action} className="row-form">
      <input type="hidden" name="user_id" value={userId} />
      {asking && <input type="hidden" name="confirm" value="yes" />}
      <button type="submit" name="action" value={blocked ? "unblock" : "block"} className="btn btn-sm" onClick={remember} disabled={pending}>{blocked ? "Unblock" : "Block"}</button>
      <button type="button" className="btn btn-sm btn-icon btn-danger" aria-label={`Remove ${who || "this player"}`} title={`Remove ${who || "this player"}`} onClick={(e) => { remember(e); setAsking(true); }} disabled={pending}><Trash2 aria-hidden="true" size={14} strokeWidth={1} /></button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove ${who || "this player"}?`}
        goAhead={<button type="submit" name="action" value="remove" className="btn btn-danger" disabled={pending}>Remove Player</button>}
      >
        Their account and everything saved with it are deleted for good. This cannot be undone.
      </ConfirmDialog>
      <HeldError source={`player:${userId}`} text={held} />
    </form>
  );
}
