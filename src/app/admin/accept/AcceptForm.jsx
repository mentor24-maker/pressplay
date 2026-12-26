"use client";
/** The new-password form for accepting a staff role (PP-60). */
import { useActionState } from "react";
import { accept } from "./actions";

export default function AcceptForm({ tokenHash }) {
  const [state, action, pending] = useActionState(accept, null);
  if (state?.invalid) return <p role="alert"><strong>{state.error}</strong></p>;
  return (
    <form action={action} style={{ display: "grid", gap: 12, maxWidth: 320 }}>
      <input type="hidden" name="token_hash" value={tokenHash} />
      <p>Choose a new password. It replaces the one on your player account.</p>
      <label>New Password<br /><input type="password" name="password" required minLength={8} autoComplete="new-password" style={{ width: "100%" }} /></label>
      <label>Type It Again<br /><input type="password" name="again" required minLength={8} autoComplete="new-password" style={{ width: "100%" }} /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" disabled={pending}>{pending ? "Saving…" : "Accept and Continue"}</button>
    </form>
  );
}
