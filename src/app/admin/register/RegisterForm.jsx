"use client";
/** The invited person's password form (PP-47). A bad or used link replaces the form with the plain message. */
import { useActionState } from "react";
import { register } from "./actions";

export default function RegisterForm({ tokenHash, type }) {
  const [state, action, pending] = useActionState(register, null);
  if (state?.invalid) return <p role="alert"><strong>{state.error}</strong></p>;
  return (
    <form action={action} style={{ display: "grid", gap: 12, maxWidth: 320 }}>
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <label>Choose a password<br /><input type="password" name="password" required minLength={8} autoComplete="new-password" style={{ width: "100%" }} /></label>
      <label>Type it again<br /><input type="password" name="again" required minLength={8} autoComplete="new-password" style={{ width: "100%" }} /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" disabled={pending}>{pending ? "Saving…" : "Set password and continue"}</button>
    </form>
  );
}
