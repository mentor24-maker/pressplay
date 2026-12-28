"use client";
/** The Subscribers page's Remove button (PP-101). It opens the admin's confirm dialog, naming the address, before it does anything (PP-83). The result goes to the admin's message strip, naming the address (PP-82). */
import { useEffect, useState } from "react";
import { removeSubscriberAction } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";
import { Trash2 } from "lucide-react";
import ConfirmDialog, { useReturnFocus } from "../ConfirmDialog";

export function SubscriberButtons({ id, who = "" }) {
  const [state, action, pending, held] = useReportedAction(`subscriber:${id}`, removeSubscriberAction, { subject: who });
  const [asking, setAsking] = useState(false);
  const opener = useReturnFocus(pending);
  // The question closes once the step has started, not on the click: the form must still hold its confirm field when it is sent.
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={action} className="row-form">
      <input type="hidden" name="id" value={id} />
      {asking && <input type="hidden" name="confirm" value="yes" />}
      <button ref={opener} type="button" className="btn btn-sm btn-icon btn-danger" aria-label={`Remove ${who || "this subscriber"}`} title={`Remove ${who || "this subscriber"}`} onClick={() => setAsking(true)} disabled={pending}><Trash2 aria-hidden="true" size={14} strokeWidth={1} /></button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove ${who || "this subscriber"}?`}
        goAhead={<button type="submit" className="btn btn-danger" disabled={pending}>Remove Subscriber</button>}
      >
        This address is deleted from the list for good and will not be in the next download. They can sign up again later. This cannot be undone.
      </ConfirmDialog>
      <HeldError source={`subscriber:${id}`} text={held} />
    </form>
  );
}
