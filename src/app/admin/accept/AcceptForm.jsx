"use client";
/** The new-password form for accepting a staff role (PP-60). */
import { useActionState } from "react";
import { accept } from "./actions";

export default function AcceptForm({ tokenHash }) {
  const [state, action, pending] = useActionState(accept, null);
  if (state?.invalid) return <p role="alert"><strong>{state.error}</strong></p>;
  return (
    <form action={action} className="form">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <p>Choose a new password. It replaces the one on your account, so it must be different from your old one.</p>
      <label className="field"><span>New Password</span><input type="password" name="password" required minLength={8} autoComplete="new-password" className="w-short" /></label>
      <label className="field"><span>Type It Again</span><input type="password" name="again" required minLength={8} autoComplete="new-password" className="w-short" /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Saving…" : "Accept and Continue"}</button>
    </form>
  );
}
