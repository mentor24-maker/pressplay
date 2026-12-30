"use client";
/** The Users page's forms (PP-47). Remove Access asks first in the admin's confirm dialog (PP-83). Each reports its plain result or error to the admin's message strip, naming the person (PP-82). */
import { useEffect, useState } from "react";
import { inviteStaff, changeRole, removeAccess, removeHiddenAccount } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";
import { UserMinus, Trash2 } from "lucide-react";
import ConfirmDialog, { useReturnFocus } from "../ConfirmDialog";

export function InviteForm() {
  const [state, action, pending, held] = useReportedAction("user:invite", inviteStaff, { subject: "Invite" });
  return (
    <form action={action} className="form">
      <label className="field"><span>Email</span><input type="email" name="email" required className="w-short" /></label>
      <label className="field-inline"><span>Role</span>
        <select name="role" defaultValue="editor"><option value="editor">Editor</option><option value="admin">Admin</option></select>
      </label>
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Inviting…" : "Send Invite"}</button>
      <HeldError source="user:invite" text={held} />
    </form>
  );
}

export function RoleForm({ userId, role, who = "" }) {
  const [state, action, pending, held] = useReportedAction(`user:${userId}:role`, changeRole, { subject: who });
  return (
    <form action={action} className="row-form">
      <input type="hidden" name="user_id" value={userId} />
      <label className="field-inline"><span>Role</span><select name="role" defaultValue={role}><option value="editor">Editor</option><option value="admin">Admin</option></select></label>
      <button type="submit" className="btn btn-sm" disabled={pending}>Change</button>
      <HeldError source={`user:${userId}:role`} text={held} />
    </form>
  );
}

export function RemoveForm({ userId, who = "" }) {
  const [state, action, pending, held] = useReportedAction(`user:${userId}:remove`, removeAccess, { subject: who });
  const [asking, setAsking] = useState(false);
  const opener = useReturnFocus(pending);
  // The question closes once the step has started, not on the click: the form must still hold its confirm field when it is sent.
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={action} className="row-form">
      <input type="hidden" name="user_id" value={userId} />
      {asking && <input type="hidden" name="confirm" value="yes" />}
      <button ref={opener} type="button" className="btn btn-sm btn-icon btn-danger" aria-label={`Remove access for ${who || "this person"}`} title={`Remove access for ${who || "this person"}`} onClick={() => setAsking(true)} disabled={pending}><UserMinus aria-hidden="true" size={14} strokeWidth={1} /></button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove access for ${who || "this person"}?`}
        goAhead={<button type="submit" className="btn btn-danger" disabled={pending}>Remove Access</button>}
      >
        Every admin page will refuse them. Their account stays, and you can invite them again later.
      </ConfirmDialog>
      <HeldError source={`user:${userId}:remove`} text={held} />
    </form>
  );
}

/** PP-145: clears an account that is on no admin list. Asks first, naming the email; the server checks again that it is not staff or a player. */
export function RemoveAccountForm({ userId, who = "", state: expected = "none:clean", warning = "" }) {
  const [state, action, pending, held] = useReportedAction(`user:${userId}:account`, removeHiddenAccount, { subject: who });
  const [asking, setAsking] = useState(false);
  const opener = useReturnFocus(pending);
  // The question closes once the step has started, not on the click: the form must still hold its confirm field when it is sent.
  useEffect(() => { if (pending) setAsking(false); }, [pending]);
  return (
    <form action={action} className="row-form">
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="state" value={expected} />
      {asking && <input type="hidden" name="confirm" value="yes" />}
      <button ref={opener} type="button" className="btn btn-sm btn-icon btn-danger" aria-label={`Remove the account for ${who || "this person"}`} title={`Remove the account for ${who || "this person"}`} onClick={() => setAsking(true)} disabled={pending}><Trash2 aria-hidden="true" size={14} strokeWidth={1} /></button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove the account for ${who || "this person"}?`}
        goAhead={<button type="submit" className="btn btn-danger" disabled={pending}>Remove Account</button>}
      >
        {warning ? `${warning} ` : ""}The account is deleted for good, so this email can register again. This cannot be undone.
      </ConfirmDialog>
      <HeldError source={`user:${userId}:account`} text={held} />
    </form>
  );
}
