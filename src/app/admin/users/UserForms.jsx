"use client";
/** The Users page's forms (PP-47). Each shows the action's plain result or error beside it. */
import { useActionState } from "react";
import { inviteStaff, changeRole, removeAccess } from "./actions";

function Result({ state }) {
  if (state?.error) return <p role="alert"><strong>{state.error}</strong></p>;
  if (state?.message) return <p role="status">{state.message}</p>;
  return null;
}

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteStaff, null);
  return (
    <form action={action} className="form">
      <label className="field"><span>Email</span><input type="email" name="email" required className="w-short" /></label>
      <label className="field-inline"><span>Role</span>
        <select name="role" defaultValue="editor"><option value="editor">Editor</option><option value="admin">Admin</option></select>
      </label>
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Inviting…" : "Send Invite"}</button>
      <Result state={state} />
    </form>
  );
}

export function RoleForm({ userId, role }) {
  const [state, action, pending] = useActionState(changeRole, null);
  return (
    <form action={action} className="btn-row" style={{ display: "inline-flex" }}>
      <input type="hidden" name="user_id" value={userId} />
      <label className="field-inline"><span>Role</span><select name="role" defaultValue={role}><option value="editor">Editor</option><option value="admin">Admin</option></select></label>
      <button type="submit" className="btn btn-sm" disabled={pending}>Change</button>
      <Result state={state} />
    </form>
  );
}

export function RemoveForm({ userId }) {
  const [state, action, pending] = useActionState(removeAccess, null);
  return (
    <form action={action} className="btn-row" style={{ display: "inline-flex" }}>
      <input type="hidden" name="user_id" value={userId} />
      <button type="submit" className="btn btn-sm btn-danger" disabled={pending}>Remove Access</button>
      <Result state={state} />
    </form>
  );
}
