"use client";
/** The Users page's forms (PP-47). Each reports its plain result or error to the admin's message strip, naming the person (PP-82). */
import { inviteStaff, changeRole, removeAccess } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";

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
    <form action={action} className="btn-row" style={{ display: "inline-flex" }}>
      <input type="hidden" name="user_id" value={userId} />
      <label className="field-inline"><span>Role</span><select name="role" defaultValue={role}><option value="editor">Editor</option><option value="admin">Admin</option></select></label>
      <button type="submit" className="btn btn-sm" disabled={pending}>Change</button>
      <HeldError source={`user:${userId}:role`} text={held} />
    </form>
  );
}

export function RemoveForm({ userId, who = "" }) {
  const [state, action, pending, held] = useReportedAction(`user:${userId}:remove`, removeAccess, { subject: who });
  return (
    <form action={action} className="btn-row" style={{ display: "inline-flex" }}>
      <input type="hidden" name="user_id" value={userId} />
      <button type="submit" className="btn btn-sm btn-danger" disabled={pending}>Remove Access</button>
      <HeldError source={`user:${userId}:remove`} text={held} />
    </form>
  );
}
